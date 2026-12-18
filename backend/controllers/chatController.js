const fs = require('fs');
const { query } = require('../config/database');
const { sanitizeString, parsePositiveInt } = require('../utils/validators');

function resolveSenderRole(user, caregiversForPatient) {
  if (user.role === 'patient') return 'patient';
  const match = caregiversForPatient.find((c) => c.caregiver_user_id === user.id);
  if (!match) return 'caregiver';
  if (match.caregiver_role_type === 'doctor' || /doctor|dr\.|physician/i.test(match.relationship || '')) {
    return 'doctor';
  }
  return match.caregiver_role_type || 'family';
}

async function ensureVerifiedChatParticipant(req) {
  const patient = req.patientProfile;
  const user = req.user;

  const authorizedContacts = await query(
    `SELECT cp.id, cp.caregiver_user_id, cp.caregiver_name, cp.relationship, cp.caregiver_role_type,
            COALESCE(cp.avatar_url, cu.avatar_url) AS avatar_url,
            cp.contact_number, cp.email, COALESCE(cpa.access_status, 'active') AS access_status
     FROM caregiver_profiles cp
     LEFT JOIN caregiver_patient_access cpa ON cpa.caregiver_profile_id = cp.id AND cpa.patient_id = ?
     LEFT JOIN users cu ON cu.id = cp.caregiver_user_id
     WHERE (cpa.patient_id = ? AND cpa.access_status = 'active')
        OR (cp.owner_user_id = ? AND COALESCE(cpa.access_status, 'active') = 'active')
     ORDER BY cp.caregiver_role_type = 'doctor' DESC, cp.caregiver_name ASC`,
    [patient.id, patient.id, patient.user_id]
  );

  // Patient owner is always authorized for their own family/doctor circle;
  // Caregiver users must have an active caregiver_patient_access link verified by requirePatientAccess.
  if (user.role === 'caregiver') {
    const linked = authorizedContacts.find((c) => c.caregiver_user_id === user.id);
    if (!linked) {
      const err = new Error('Access denied: Only verified family members and assigned doctors can enter this private chat.');
      err.status = 403;
      throw err;
    }
  }

  return { patient, authorizedContacts, senderRole: resolveSenderRole(user, authorizedContacts) };
}

async function getChatContacts(req, res, next) {
  try {
    const { patient, authorizedContacts } = await ensureVerifiedChatParticipant(req);
    const reports = await query(
      `SELECT id, title, report_type, report_date, mime_type
       FROM medical_checkup_reports
       WHERE patient_id = ?
       ORDER BY COALESCE(report_date, DATE(created_at)) DESC, created_at DESC`,
      [patient.id]
    );

    const familyMembers = authorizedContacts.filter((c) => c.caregiver_role_type !== 'doctor');
    const doctors = authorizedContacts.filter((c) => c.caregiver_role_type === 'doctor');

    return res.json({
      patient: {
        id: patient.id,
        userId: patient.user_id,
        fullName: patient.full_name,
        avatarUrl: patient.avatar_url || null
      },
      familyMembers,
      doctors,
      contacts: authorizedContacts,
      shareableReports: reports
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
}

async function listMessages(req, res, next) {
  try {
    const { patient } = await ensureVerifiedChatParticipant(req);
    const scope = ['family_group', 'doctor', 'caregiver'].includes(req.query.scope)
      ? req.query.scope
      : null;
    const sinceId = parsePositiveInt(req.query.sinceId);
    const targetCgId = parsePositiveInt(req.query.caregiverId);

    const clauses = ['m.patient_id = ?'];
    const params = [patient.id];

    if (scope) {
      clauses.push('m.recipient_scope = ?');
      params.push(scope);
    }
    if (targetCgId) {
      clauses.push('(m.target_caregiver_id = ? OR m.target_caregiver_id IS NULL)');
      params.push(targetCgId);
    }
    if (sinceId) {
      clauses.push('m.id > ?');
      params.push(sinceId);
    }

    const messages = await query(
      `SELECT m.*, COALESCE(u.avatar_url, pp.avatar_url) AS sender_avatar_url,
              r.title AS report_title, r.report_type AS report_type, r.mime_type AS report_mime_type, r.report_date AS report_date
       FROM family_chat_messages m
       LEFT JOIN users u ON u.id = m.sender_user_id
       LEFT JOIN patient_profiles pp ON pp.user_id = u.id
       LEFT JOIN medical_checkup_reports r ON r.id = m.shared_report_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY m.id ASC
       LIMIT 200`,
      params
    );

    return res.json({ messages });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
}

async function postMessage(req, res, next) {
  try {
    const { patient, authorizedContacts, senderRole } = await ensureVerifiedChatParticipant(req);

    const recipientScope = ['family_group', 'doctor', 'caregiver'].includes(req.body.recipientScope)
      ? req.body.recipientScope
      : 'family_group';
    const targetCaregiverId = parsePositiveInt(req.body.targetCaregiverId);
    if (targetCaregiverId) {
      const validCg = authorizedContacts.some((c) => c.id === targetCaregiverId);
      if (!validCg) {
        return res.status(403).json({ error: 'Target recipient is not an authorized family member or doctor.' });
      }
    }

    const messageType = ['text', 'sticker', 'report_share'].includes(req.body.messageType)
      ? req.body.messageType
      : 'text';
    const content = sanitizeString(req.body.content, 2000);
    const sharedReportId = parsePositiveInt(req.body.sharedReportId);

    if (messageType === 'text' && !content) {
      return res.status(400).json({ error: 'Message text cannot be empty.' });
    }
    if (messageType === 'report_share') {
      if (!sharedReportId) {
        return res.status(400).json({ error: 'Please select a checkup report to share.' });
      }
      const rep = await query(
        'SELECT id, title FROM medical_checkup_reports WHERE id = ? AND patient_id = ? LIMIT 1',
        [sharedReportId, patient.id]
      );
      if (!rep.length) {
        return res.status(404).json({ error: 'Shared checkup report not found for this patient.' });
      }
    }

    const insertRes = await query(
      `INSERT INTO family_chat_messages (
         patient_id, sender_user_id, sender_role, sender_name, recipient_scope,
         target_caregiver_id, message_type, content, shared_report_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        patient.id,
        req.user.id,
        senderRole,
        req.user.full_name,
        recipientScope,
        targetCaregiverId,
        messageType,
        content || (messageType === 'report_share' ? 'Shared medical checkup report' : 'Health sticker'),
        sharedReportId
      ]
    );

    const rows = await query(
      `SELECT m.*, u.avatar_url AS sender_avatar_url,
              r.title AS report_title, r.report_type AS report_type, r.mime_type AS report_mime_type, r.report_date AS report_date
       FROM family_chat_messages m
       LEFT JOIN users u ON u.id = m.sender_user_id
       LEFT JOIN medical_checkup_reports r ON r.id = m.shared_report_id
       WHERE m.id = ? LIMIT 1`,
      [insertRes.insertId]
    );

    return res.status(201).json({ messageRecord: rows[0] });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
}

async function postVoiceNote(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please record a voice message first.' });
    }

    const { patient, authorizedContacts, senderRole } = await ensureVerifiedChatParticipant(req);
    const recipientScope = ['family_group', 'doctor', 'caregiver'].includes(req.body.recipientScope)
      ? req.body.recipientScope
      : 'family_group';
    const targetCaregiverId = parsePositiveInt(req.body.targetCaregiverId);
    if (targetCaregiverId && !authorizedContacts.some((c) => c.id === targetCaregiverId)) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
      return res.status(403).json({ error: 'Target recipient is not an authorized family member or doctor.' });
    }

    const durationRaw = Number(req.body.durationSec);
    const durationSec = Number.isFinite(durationRaw) && durationRaw >= 0 ? Math.min(600, Math.round(durationRaw)) : 5;
    const voiceUrl = `/uploads/voice/${req.file.filename}`;

    const insertRes = await query(
      `INSERT INTO family_chat_messages (
         patient_id, sender_user_id, sender_role, sender_name, recipient_scope,
         target_caregiver_id, message_type, content, voice_audio_url, duration_sec
       ) VALUES (?, ?, ?, ?, ?, ?, 'voice', ?, ?, ?)`,
      [
        patient.id,
        req.user.id,
        senderRole,
        req.user.full_name,
        recipientScope,
        targetCaregiverId,
        sanitizeString(req.body.content, 300) || `Voice message (${durationSec}s)`,
        voiceUrl,
        durationSec
      ]
    );

    const rows = await query(
      `SELECT m.*, u.avatar_url AS sender_avatar_url
       FROM family_chat_messages m
       LEFT JOIN users u ON u.id = m.sender_user_id
       WHERE m.id = ? LIMIT 1`,
      [insertRes.insertId]
    );

    return res.status(201).json({ messageRecord: rows[0] });
  } catch (err) {
    if (req.file?.path) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
    }
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
}

module.exports = {
  getChatContacts,
  listMessages,
  postMessage,
  postVoiceNote
};
