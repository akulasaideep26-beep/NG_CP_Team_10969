const fs = require('fs');
const { query, pool } = require('../config/database');
const { validateMagicBytes } = require('../middleware/upload');
const { isValidEmail, isValidPhone, sanitizeString, parsePositiveInt } = require('../utils/validators');

function resolveCaregiverRoleType(rawType, relationship = '') {
  if (['family', 'doctor', 'caregiver'].includes(rawType)) return rawType;
  if (/doctor|dr\.|physician|clinician/i.test(relationship)) return 'doctor';
  return 'family';
}

async function listCaregivers(req, res, next) {
  try {
    if (req.user.role === 'caregiver') {
      // Return patients assigned to this caregiver (authorized only)
      const assigned = await query(
        `SELECT cp.id AS caregiver_profile_id, cp.caregiver_name, cp.relationship, cp.caregiver_role_type,
                COALESCE(cp.avatar_url, cu.avatar_url) AS caregiver_avatar_url, cp.follow_up_notes,
                cpa.patient_id, pp.full_name AS patient_name, pp.age AS patient_age,
                COALESCE(pp.avatar_url, pu.avatar_url) AS patient_avatar_url,
                pp.contact_number AS patient_contact, pp.known_health_conditions,
                cpa.can_view_medications, cpa.can_view_dose_status, cpa.can_view_meal_checkins,
                cpa.can_view_reminders, cpa.can_manage_schedules, cpa.access_status
         FROM caregiver_profiles cp
         INNER JOIN caregiver_patient_access cpa ON cpa.caregiver_profile_id = cp.id
         INNER JOIN patient_profiles pp ON pp.id = cpa.patient_id
         LEFT JOIN users pu ON pu.id = pp.user_id
         LEFT JOIN users cu ON cu.id = cp.caregiver_user_id
         WHERE cp.caregiver_user_id = ? AND cpa.access_status != 'revoked'
         ORDER BY pp.full_name ASC`,
        [req.user.id]
      );
      return res.json({ role: 'caregiver', caregivers: [], assignedPatients: assigned });
    }

    const patientRows = await query('SELECT id FROM patient_profiles WHERE user_id = ? LIMIT 1', [req.user.id]);
    const patientId = patientRows.length ? patientRows[0].id : null;

    const caregivers = await query(
      `SELECT cp.*, COALESCE(cp.avatar_url, cu.avatar_url) AS resolved_avatar_url,
              cpa.id AS access_id, cpa.patient_id, cpa.can_view_medications, cpa.can_view_dose_status,
              cpa.can_view_meal_checkins, cpa.can_view_reminders, cpa.can_manage_schedules, cpa.access_status,
              pp.full_name AS assigned_patient_name
       FROM caregiver_profiles cp
       LEFT JOIN caregiver_patient_access cpa ON cpa.caregiver_profile_id = cp.id
       LEFT JOIN patient_profiles pp ON pp.id = cpa.patient_id
       LEFT JOIN users cu ON cu.id = cp.caregiver_user_id
       WHERE cp.owner_user_id = ?
       ORDER BY cp.created_at DESC`,
      [req.user.id]
    );

    return res.json({
      role: 'patient',
      patientId,
      caregivers: caregivers.map((c) => ({ ...c, avatar_url: c.resolved_avatar_url || c.avatar_url || null })),
      assignedPatients: []
    });
  } catch (err) {
    next(err);
  }
}

async function createCaregiver(req, res, next) {
  if (req.user.role !== 'patient') {
    return res.status(403).json({ error: 'Only patient accounts can add or manage their caregiver assignments.' });
  }

  const conn = await pool.getConnection();
  try {
    const caregiverName = sanitizeString(req.body.caregiverName || req.body.caregiver_name, 150);
    const contactNumber = sanitizeString(req.body.contactNumber || req.body.contact_number, 30);
    const email = sanitizeString(req.body.email, 190)?.toLowerCase();
    const relationship = sanitizeString(req.body.relationship, 80);
    const caregiverRoleType = resolveCaregiverRoleType(req.body.caregiverRoleType || req.body.caregiver_role_type, relationship);
    const avatarUrl = sanitizeString(req.body.avatarUrl || req.body.avatar_url, 500);
    const followUpNotes = sanitizeString(req.body.followUpNotes || req.body.follow_up_notes, 1000);

    if (!caregiverName || !isValidPhone(contactNumber) || !isValidEmail(email) || !relationship) {
      return res.status(400).json({ error: 'Caregiver name, valid contact number, valid email, and relationship are required.' });
    }

    const patientRows = await query('SELECT id FROM patient_profiles WHERE user_id = ? LIMIT 1', [req.user.id]);
    if (!patientRows.length) {
      return res.status(404).json({ error: 'Patient profile not found.' });
    }
    const ownPatientId = patientRows[0].id;
    const requestedPatientId = parsePositiveInt(req.body.patientId || req.body.patient_id) || ownPatientId;
    if (requestedPatientId !== ownPatientId) {
      return res.status(403).json({ error: 'You can only assign caregivers to your own patient profile.' });
    }

    // Link existing caregiver user account if registered
    const matchingCaregiverUsers = await query(
      `SELECT id FROM users WHERE LOWER(email) = ? AND role = 'caregiver' LIMIT 1`,
      [email]
    );
    const caregiverUserId = matchingCaregiverUsers.length ? matchingCaregiverUsers[0].id : null;

    await conn.beginTransaction();

    const [cpRes] = await conn.execute(
      `INSERT INTO caregiver_profiles (owner_user_id, caregiver_user_id, caregiver_name, contact_number, email, relationship, caregiver_role_type, avatar_url, follow_up_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, caregiverUserId, caregiverName, contactNumber, email, relationship, caregiverRoleType, avatarUrl, followUpNotes]
    );

    await conn.execute(
      `INSERT INTO caregiver_patient_access (
         caregiver_profile_id, patient_id, can_view_medications, can_view_dose_status,
         can_view_meal_checkins, can_view_reminders, can_manage_schedules, access_status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cpRes.insertId,
        ownPatientId,
        req.body.canViewMedications !== false ? 1 : 0,
        req.body.canViewDoseStatus !== false ? 1 : 0,
        req.body.canViewMealCheckins !== false ? 1 : 0,
        req.body.canViewReminders !== false ? 1 : 0,
        req.body.canManageSchedules === true ? 1 : 0,
        ['active', 'paused', 'revoked'].includes(req.body.accessStatus) ? req.body.accessStatus : 'active'
      ]
    );

    await conn.commit();

    return res.status(201).json({
      message: 'Caregiver added and permissions saved.',
      caregiverId: cpRes.insertId
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

async function updateCaregiver(req, res, next) {
  if (req.user.role !== 'patient') {
    return res.status(403).json({ error: 'Only patient accounts can edit caregiver records.' });
  }
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid caregiver ID.' });

    const existing = await query(
      'SELECT * FROM caregiver_profiles WHERE id = ? AND owner_user_id = ? LIMIT 1',
      [id, req.user.id]
    );
    if (!existing.length) {
      return res.status(404).json({ error: 'Caregiver record not found.' });
    }

    const cur = existing[0];
    const caregiverName = sanitizeString(req.body.caregiverName ?? cur.caregiver_name, 150);
    const contactNumber = sanitizeString(req.body.contactNumber ?? cur.contact_number, 30);
    const email = sanitizeString(req.body.email ?? cur.email, 190)?.toLowerCase();
    const relationship = sanitizeString(req.body.relationship ?? cur.relationship, 80);
    const caregiverRoleType = resolveCaregiverRoleType(
      req.body.caregiverRoleType ?? req.body.caregiver_role_type ?? cur.caregiver_role_type,
      relationship
    );
    const followUpNotes = sanitizeString(req.body.followUpNotes !== undefined ? req.body.followUpNotes : cur.follow_up_notes, 1000);

    if (!caregiverName || !isValidPhone(contactNumber) || !isValidEmail(email) || !relationship) {
      return res.status(400).json({ error: 'Valid name, contact number, email, and relationship are required.' });
    }

    const matchingUser = await query(`SELECT id FROM users WHERE LOWER(email) = ? AND role = 'caregiver' LIMIT 1`, [email]);
    const caregiverUserId = matchingUser.length ? matchingUser[0].id : cur.caregiver_user_id;

    await query(
      `UPDATE caregiver_profiles
       SET caregiver_user_id = ?, caregiver_name = ?, contact_number = ?, email = ?, relationship = ?, caregiver_role_type = ?, follow_up_notes = ?
       WHERE id = ? AND owner_user_id = ?`,
      [caregiverUserId, caregiverName, contactNumber, email, relationship, caregiverRoleType, followUpNotes, id, req.user.id]
    );

    await query(
      `UPDATE caregiver_patient_access
       SET can_view_medications = ?, can_view_dose_status = ?, can_view_meal_checkins = ?,
           can_view_reminders = ?, can_manage_schedules = ?, access_status = ?
       WHERE caregiver_profile_id = ?`,
      [
        req.body.canViewMedications !== false ? 1 : 0,
        req.body.canViewDoseStatus !== false ? 1 : 0,
        req.body.canViewMealCheckins !== false ? 1 : 0,
        req.body.canViewReminders !== false ? 1 : 0,
        req.body.canManageSchedules === true ? 1 : 0,
        ['active', 'paused', 'revoked'].includes(req.body.accessStatus) ? req.body.accessStatus : 'active',
        id
      ]
    );

    return res.json({ message: 'Caregiver updated successfully.' });
  } catch (err) {
    next(err);
  }
}

async function deleteCaregiver(req, res, next) {
  if (req.user.role !== 'patient') {
    return res.status(403).json({ error: 'Only patient accounts can delete caregiver records.' });
  }
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid caregiver ID.' });

    const existing = await query(
      'SELECT id FROM caregiver_profiles WHERE id = ? AND owner_user_id = ? LIMIT 1',
      [id, req.user.id]
    );
    if (!existing.length) {
      return res.status(404).json({ error: 'Caregiver record not found.' });
    }

    await query('DELETE FROM caregiver_profiles WHERE id = ? AND owner_user_id = ?', [id, req.user.id]);
    return res.json({ message: 'Caregiver removed.' });
  } catch (err) {
    next(err);
  }
}

async function uploadCaregiverAvatar(req, res, next) {
  if (req.user.role !== 'patient') {
    if (req.file?.path) try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
    return res.status(403).json({ error: 'Only patient accounts can upload caregiver profile photos.' });
  }
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      if (req.file?.path) try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
      return res.status(400).json({ error: 'Invalid caregiver ID.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a JPG, PNG, or WEBP caregiver photo.' });
    }
    if (!validateMagicBytes(req.file.path, req.file.mimetype)) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
      return res.status(400).json({ error: 'Invalid image file signature.' });
    }

    const existing = await query('SELECT id FROM caregiver_profiles WHERE id = ? AND owner_user_id = ? LIMIT 1', [
      id,
      req.user.id
    ]);
    if (!existing.length) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
      return res.status(404).json({ error: 'Caregiver record not found.' });
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;
    await query('UPDATE caregiver_profiles SET avatar_url = ? WHERE id = ? AND owner_user_id = ?', [
      avatarUrl,
      id,
      req.user.id
    ]);

    return res.json({ message: 'Caregiver photo updated.', avatarUrl });
  } catch (err) {
    if (req.file?.path) try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
    next(err);
  }
}

module.exports = {
  listCaregivers,
  createCaregiver,
  updateCaregiver,
  deleteCaregiver,
  uploadCaregiverAvatar
};
