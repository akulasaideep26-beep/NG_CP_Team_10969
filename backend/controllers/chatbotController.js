const { query } = require('../config/database');
const { getDailyDoses } = require('../services/scheduleService');
const { sanitizeString } = require('../utils/validators');

async function buildLiveContext(patient, user) {
  const daily = await getDailyDoses(patient.id);
  const caregivers = await query(
    `SELECT cp.caregiver_name, cp.relationship, cp.caregiver_role_type,
            cpa.can_view_medications, cpa.can_view_dose_status, cpa.can_view_meal_checkins,
            cpa.can_view_reminders, cpa.can_manage_schedules, cpa.access_status
     FROM caregiver_profiles cp
     LEFT JOIN caregiver_patient_access cpa ON cpa.caregiver_profile_id = cp.id AND cpa.patient_id = ?
     WHERE cp.owner_user_id = ?`,
    [patient.id, patient.user_id]
  );
  const reportsCount = await query(
    'SELECT COUNT(*) AS cnt FROM medical_checkup_reports WHERE patient_id = ?',
    [patient.id]
  );

  return {
    userName: user.full_name,
    patientName: patient.full_name,
    role: user.role,
    summary: daily.summary,
    doses: daily.doses,
    caregivers,
    reportsCount: reportsCount[0]?.cnt || 0
  };
}

function buildRuleBasedReply(messageText, ctx) {
  const q = messageText.toLowerCase();
  const actions = [];

  if (/voice|alarm|speak|vibration|snooze|sound|ring|telugu|hindi|tamil|language/.test(q)) {
    actions.push({ label: 'Open Reminders & Voice Settings', href: '/reminders.html' });
    actions.push({ label: 'Language & Volume Settings', href: '/settings.html' });
    return {
      reply:
        `MediTrack Voice Reminders stay open for 1 full minute (60 seconds), vibrate your device, and automatically repeat your personalized voice alert 3 times in your selected language (English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, or Bengali). You can press Taken, Snooze 10 Min, or Skip anytime. Use "Test Full-Screen Alarm" in Reminders or toggle Voice-Over in Settings.`,
      actions
    };
  }

  if (/caregiver|permission|access|privacy|family|doctor|chat|message/.test(q)) {
    actions.push({ label: 'Manage Caregiver Permissions', href: '/caregivers.html' });
    actions.push({ label: 'Open Private Family & Doctor Chat', href: '/family-chat.html' });
    const activeCount = ctx.caregivers.filter((c) => c.access_status === 'active').length;
    return {
      reply:
        `You currently have ${activeCount} active caregiver(s) connected. In the Caregivers page, patients control 5 toggles per person (Medication Activity, Dose Status, Meal Check-ins, Reminders, and Schedule Editing) plus Pause/Revoke access and Profile Photos. Only verified family members and your assigned doctor can join your Private Family & Doctor Chat.`,
      actions
    };
  }

  if (/report|checkup|lab|scan|pdf|prescription|upload|vault/.test(q)) {
    actions.push({ label: 'Open Medication & Report Vault', href: '/medication.html' });
    return {
      reply:
        `You currently have ${ctx.reportsCount} saved medical checkup report(s). Go to Medication Schedule -> Checkup Reports Vault to upload lab PDFs or scans, preview them anytime, or share them directly with your Family Doctor inside Family & Doctor Chat.`,
      actions
    };
  }

  if (/meal|food|eat|breakfast|lunch|snacks|dinner|exercise|nutrition|diet/.test(q)) {
    actions.push({ label: 'Open Food & Nutrition', href: '/nutrition.html' });
    return {
      reply:
        `Your Dashboard automatically matches meals by time of day (Breakfast in morning, Lunch in afternoon, Snacks in evening, Dinner at night). Open Food & Nutrition to mark all 4 meals with Yes/No, track water glasses, and view prescription-aware diet and gentle exercise cards.`,
      actions
    };
  }

  if (/medicine|tablet|dose|schedule|pending|taken|next|today|what/.test(q)) {
    actions.push({ label: 'View Medication Schedule', href: '/medication.html' });
    actions.push({ label: 'Open Dashboard', href: '/dashboard.html' });
    const pendingList = ctx.doses
      .filter((d) => d.status === 'Pending' || d.status === 'Snoozed')
      .map((d) => `${d.medicine_name} (${String(d.scheduled_time).slice(0, 5)} - ${d.food_instruction})`);
    return {
      reply:
        `Today for ${ctx.patientName}: ${ctx.summary.scheduledDoses} scheduled doses (${ctx.summary.takenDoses} taken, ${ctx.summary.pendingDoses} pending, ${ctx.summary.skippedDoses || 0} skipped).` +
        (pendingList.length ? ` Remaining today: ${pendingList.join(', ')}.` : ' All scheduled doses for today are handled!'),
      actions
    };
  }

  if (/photo|avatar|profile|security|emergency/.test(q)) {
    actions.push({ label: 'Open Patient Profile', href: '/profile.html' });
    return {
      reply:
        `For safety verification, you can upload your Profile Photo in Patient Profile and Caregiver photos in Caregivers. Your uploaded medicine strip photos also appear automatically on the 1-minute alarm screen so tablets are easy to recognize.`,
      actions
    };
  }

  actions.push({ label: 'Dashboard', href: '/dashboard.html' });
  actions.push({ label: 'Medication Schedule', href: '/medication.html' });
  actions.push({ label: 'Family & Doctor Chat', href: '/family-chat.html' });
  return {
    reply:
      `Hello ${ctx.userName}! I am the MediTrack AI Assistant. Ask me about today's pending tablets (${ctx.summary.pendingDoses} pending), 1-minute multilingual voice & vibration alarms, caregiver privacy permissions, checkup reports (${ctx.reportsCount} saved), meals, or how to navigate any section.`,
    actions
  };
}

async function askChatbot(req, res, next) {
  try {
    const messageText = sanitizeString(req.body.message, 1000);
    if (!messageText) {
      return res.status(400).json({ error: 'Please type a question for MediTrack AI Assistant.' });
    }

    const ctx = await buildLiveContext(req.patientProfile, req.user);
    const fallback = buildRuleBasedReply(messageText, ctx);

    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      try {
        const prompt = `You are MediTrack AI Assistant, a friendly, calm, senior-friendly healthcare navigation assistant inside MediTrack Care. Never give medical diagnoses; focus on explaining app usage, schedule facts, caregiver permissions, voice-over reminders, report vault, and nutrition check-ins concisely in 2-4 sentences.
Context: Patient=${ctx.patientName}, Role=${ctx.role}, ScheduledToday=${ctx.summary.scheduledDoses}, Taken=${ctx.summary.takenDoses}, Pending=${ctx.summary.pendingDoses}, Caregivers=${ctx.caregivers.length}, SavedReports=${ctx.reportsCount}.
User Question: ${messageText}`;

        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }]
            })
          }
        );
        if (resp.ok) {
          const json = await resp.json();
          const aiText = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (aiText) {
            return res.json({ reply: aiText, actions: fallback.actions, poweredBy: 'gemini' });
          }
        }
      } catch {
        // Use grounded local assistant fallback
      }
    }

    return res.json({ reply: fallback.reply, actions: fallback.actions, poweredBy: 'meditrack-assistant' });
  } catch (err) {
    next(err);
  }
}

module.exports = { askChatbot };
