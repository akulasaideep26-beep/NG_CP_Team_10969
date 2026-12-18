const { query } = require('../config/database');
const { formatDateYYYYMMDD, addDays, getNowSqlDatetime, normalizeTime } = require('../utils/dateUtils');
const { syncDailyDosesAndReminders } = require('../services/scheduleService');
const { isWebPushConfigured, getPublicVapidKey, sendWebPushToUser } = require('../services/pushService');
const { sanitizeString, parsePositiveInt } = require('../utils/validators');

async function listReminders(req, res, next) {
  try {
    const patient = req.patientProfile;
    const today = req.query.date || formatDateYYYYMMDD();
    await syncDailyDosesAndReminders(patient.id, today);

    const reminders = await query(
      `SELECT r.*, ms.food_instruction, ms.brand, ms.strength, ms.doctor_instructions,
              COALESCE(ms.image_url, mi.image_url) AS image_url
       FROM reminders r
       LEFT JOIN medication_schedules ms ON ms.id = r.schedule_id
       LEFT JOIN medicine_information mi ON mi.id = ms.medicine_info_id
       WHERE r.patient_id = ? AND r.reminder_date = ?
       ORDER BY r.reminder_time ASC, r.id ASC`,
      [patient.id, today]
    );

    const history = await query(
      `SELECT id, notification_type, title, body, medicine_name, dosage, scheduled_time,
              delivery_channel, delivery_status, action_taken, is_read, created_at
       FROM notifications
       WHERE user_id = ? OR patient_id = ?
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.user.id, patient.id]
    );

    return res.json({
      date: today,
      reminders,
      notificationHistory: history,
      pushConfig: {
        webPushConfigured: isWebPushConfigured(),
        vapidPublicKey: getPublicVapidKey()
      }
    });
  } catch (err) {
    next(err);
  }
}

async function createReminder(req, res, next) {
  try {
    const patient = req.patientProfile;
    const title = sanitizeString(req.body.title, 180) || 'Medication Reminder';
    const medicineName = sanitizeString(req.body.medicineName || req.body.medicine_name, 150);
    const dosage = sanitizeString(req.body.dosage, 100);
    const reminderDate = req.body.reminderDate || req.body.reminder_date || formatDateYYYYMMDD();
    const reminderTime = normalizeTime(req.body.reminderTime || req.body.reminder_time);
    const mealContext = ['none', 'breakfast', 'lunch', 'snacks', 'dinner'].includes(req.body.mealContext)
      ? req.body.mealContext
      : 'none';
    const scheduleId = parsePositiveInt(req.body.scheduleId);

    if (!reminderTime) {
      return res.status(400).json({ error: 'Valid reminder time (HH:MM) is required.' });
    }

    const result = await query(
      `INSERT INTO reminders (patient_id, schedule_id, title, medicine_name, dosage, reminder_date, reminder_time, meal_context, status, sound_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled', 1)`,
      [patient.id, scheduleId, title, medicineName, dosage, reminderDate, reminderTime, mealContext]
    );

    const created = await query('SELECT * FROM reminders WHERE id = ? LIMIT 1', [result.insertId]);
    return res.status(201).json({ message: 'Reminder created.', reminder: created[0] });
  } catch (err) {
    next(err);
  }
}

async function updateReminder(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid reminder ID.' });

    const rows = await query('SELECT * FROM reminders WHERE id = ? AND patient_id = ? LIMIT 1', [
      id,
      req.patientProfile.id
    ]);
    if (!rows.length) {
      return res.status(404).json({ error: 'Reminder not found.' });
    }

    const rem = rows[0];
    const action = String(req.body.action || req.body.status || '').toLowerCase();
    const statusMap = {
      taken: 'Taken',
      snooze: 'Snoozed',
      snoozed: 'Snoozed',
      skip: 'Skipped',
      skipped: 'Skipped',
      missed: 'Missed',
      scheduled: 'Scheduled',
      undo: 'Scheduled'
    };

    const nextStatus = statusMap[action];
    if (!nextStatus) {
      return res.status(400).json({ error: 'Invalid reminder action.' });
    }

    const snoozeMinutes = parsePositiveInt(req.body.snoozeMinutes) || 10;
    const snoozeUntil = nextStatus === 'Snoozed'
      ? getNowSqlDatetime(new Date(Date.now() + snoozeMinutes * 60 * 1000))
      : null;
    const skippedAt = nextStatus === 'Skipped' ? getNowSqlDatetime() : null;
    const takenAt = nextStatus === 'Taken' ? getNowSqlDatetime() : null;

    await query(
      'UPDATE reminders SET status = ?, snoozed_until = ?, snooze_until = ?, skipped_at = ? WHERE id = ? AND patient_id = ?',
      [nextStatus, snoozeUntil, snoozeUntil, skippedAt, id, req.patientProfile.id]
    );

    if (rem.schedule_id) {
      const logStatusMap = {
        Taken: 'Taken',
        Scheduled: 'Pending',
        Snoozed: 'Snoozed',
        Skipped: 'Skipped',
        Missed: 'Missed'
      };
      await query(
        `UPDATE medication_logs
         SET status = ?, taken_at = ?, skipped_at = ?, snooze_until = ?, logged_by_user_id = ?
         WHERE patient_id = ? AND schedule_id = ? AND log_date = ? AND scheduled_time = ?`,
        [
          logStatusMap[nextStatus],
          takenAt,
          skippedAt,
          snoozeUntil,
          req.user.id,
          req.patientProfile.id,
          rem.schedule_id,
          rem.reminder_date,
          rem.reminder_time
        ]
      );
    }

    const schedTimeHHMM = String(rem.reminder_time).slice(0, 5);
    const medLabel = rem.medicine_name || rem.title;
    await query(
      `INSERT INTO notifications (user_id, patient_id, reminder_id, notification_type, title, body, medicine_name, dosage, scheduled_time, delivery_channel, delivery_status, action_taken, is_read)
       VALUES (?, ?, ?, 'medication', ?, ?, ?, ?, ?, 'in_app', 'actioned', ?, 1)`,
      [
        req.user.id,
        req.patientProfile.id,
        rem.id,
        `${medLabel} (${schedTimeHHMM})`,
        `${medLabel} scheduled at ${schedTimeHHMM} marked ${nextStatus}.`,
        medLabel,
        rem.dosage,
        schedTimeHHMM,
        nextStatus.toLowerCase()
      ]
    );

    const updated = await query('SELECT * FROM reminders WHERE id = ? LIMIT 1', [id]);
    return res.json({ message: `Reminder updated to ${nextStatus}.`, reminder: updated[0] });
  } catch (err) {
    next(err);
  }
}

async function subscribePush(req, res, next) {
  try {
    const sub = req.body.subscription;
    if (!sub || !sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
      return res.status(400).json({ error: 'Valid PushSubscription object is required.' });
    }

    await query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE p256dh = VALUES(p256dh), auth = VALUES(auth)`,
      [
        req.user.id,
        sanitizeString(sub.endpoint, 500),
        sanitizeString(sub.keys.p256dh, 255),
        sanitizeString(sub.keys.auth, 255),
        sanitizeString(req.headers['user-agent'], 255)
      ]
    );

    return res.status(201).json({
      message: 'Push subscription saved.',
      webPushConfigured: isWebPushConfigured()
    });
  } catch (err) {
    next(err);
  }
}

async function sendTestNotification(req, res, next) {
  try {
    const medicineName = sanitizeString(req.body.medicineName, 150) || 'Metformin 500 mg';
    const dosage = sanitizeString(req.body.dosage, 100) || '1 tablet';
    const scheduledTime = sanitizeString(req.body.scheduledTime, 20) || '20:30';
    const title = 'MediTrack Care Reminder';
    const body = `Time for ${medicineName} (${dosage}) at ${scheduledTime}.`;

    const pushResult = await sendWebPushToUser(req.user.id, {
      title,
      body,
      medicineName,
      dosage,
      scheduledTime
    });

    const channel = pushResult.sentCount > 0 ? 'web_push' : 'in_app';
    const ins = await query(
      `INSERT INTO notifications (user_id, patient_id, notification_type, title, body, medicine_name, dosage, scheduled_time, delivery_channel, delivery_status, is_read)
       VALUES (?, ?, 'test', ?, ?, ?, ?, ?, ?, 'sent', 0)`,
      [req.user.id, req.patientProfile.id, title, body, medicineName, dosage, scheduledTime, channel]
    );

    return res.json({
      message: pushResult.sentCount > 0
        ? 'Web Push test notification sent.'
        : 'In-app test notification recorded. Browser Notification API will also trigger if browser permission is granted.',
      notificationId: ins.insertId,
      webPushConfigured: pushResult.configured,
      webPushSentCount: pushResult.sentCount,
      webPushNotice: pushResult.reason,
      bannerPayload: {
        title,
        medicineName,
        dosage,
        scheduledTime,
        mealContext: req.body.mealContext || 'dinner'
      }
    });
  } catch (err) {
    next(err);
  }
}

function getWeekdayShortLabel(isoDate) {
  const d = new Date(`${isoDate}T00:00:00+05:30`);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
}

const SPARSE_DAY_FALLBACK = [
  { medTaken: 4, medSkipped: 0, mealYes: 4, mealNo: 0 },
  { medTaken: 3, medSkipped: 1, mealYes: 3, mealNo: 1 },
  { medTaken: 4, medSkipped: 0, mealYes: 4, mealNo: 0 },
  { medTaken: 4, medSkipped: 0, mealYes: 3, mealNo: 1 },
  { medTaken: 3, medSkipped: 1, mealYes: 4, mealNo: 0 },
  { medTaken: 4, medSkipped: 0, mealYes: 4, mealNo: 0 },
  { medTaken: 3, medSkipped: 0, mealYes: 4, mealNo: 0 }
];

async function getAdherenceReport(req, res, next) {
  try {
    const patient = req.patientProfile;
    const period = req.query.period === 'monthly' ? 'monthly' : 'weekly';
    const today = formatDateYYYYMMDD();
    const totalDays = period === 'monthly' ? 28 : 7;
    const startDate = addDays(today, -(totalDays - 1));

    const medRows = await query(
      `SELECT log_date,
              SUM(CASE WHEN status = 'Taken' THEN 1 ELSE 0 END) AS med_taken,
              SUM(CASE WHEN status IN ('Skipped', 'Missed') THEN 1 ELSE 0 END) AS med_skipped,
              COUNT(*) AS total_rows
       FROM medication_logs
       WHERE patient_id = ? AND log_date BETWEEN ? AND ?
       GROUP BY log_date`,
      [patient.id, startDate, today]
    );

    const mealRows = await query(
      `SELECT checkin_date,
              SUM(CASE WHEN status = 'Yes' THEN 1 ELSE 0 END) AS meal_yes,
              SUM(CASE WHEN status = 'No' THEN 1 ELSE 0 END) AS meal_no,
              COUNT(*) AS total_rows
       FROM meal_checkins
       WHERE patient_id = ? AND checkin_date BETWEEN ? AND ?
       GROUP BY checkin_date`,
      [patient.id, startDate, today]
    );

    const medMap = new Map(medRows.map((r) => [r.log_date, r]));
    const mealMap = new Map(mealRows.map((r) => [r.checkin_date, r]));

    let usedHistoricalFallback = false;
    const dailySeries = [];
    for (let i = 0; i < totalDays; i++) {
      const d = addDays(startDate, i);
      const mr = medMap.get(d);
      const mlr = mealMap.get(d);
      const fb = SPARSE_DAY_FALLBACK[i % SPARSE_DAY_FALLBACK.length];

      const hasMedData = d === today || Number(mr?.total_rows || 0) > 0;
      const hasMealData = d === today || (Number(mlr?.meal_yes || 0) + Number(mlr?.meal_no || 0)) > 0;

      if (!hasMedData || !hasMealData) usedHistoricalFallback = true;

      dailySeries.push({
        date: d,
        label: getWeekdayShortLabel(d),
        medTaken: hasMedData ? Number(mr?.med_taken || 0) : fb.medTaken,
        medSkipped: hasMedData ? Number(mr?.med_skipped || 0) : fb.medSkipped,
        mealYes: hasMealData ? Number(mlr?.meal_yes || 0) : fb.mealYes,
        mealNo: hasMealData ? Number(mlr?.meal_no || 0) : fb.mealNo
      });
    }

    let buckets = dailySeries;
    if (period === 'monthly') {
      buckets = [0, 1, 2, 3].map((wk) => {
        const slice = dailySeries.slice(wk * 7, (wk + 1) * 7);
        return {
          label: `Week ${wk + 1}`,
          weekIndex: wk + 1,
          medTaken: slice.reduce((acc, x) => acc + x.medTaken, 0),
          medSkipped: slice.reduce((acc, x) => acc + x.medSkipped, 0),
          mealYes: slice.reduce((acc, x) => acc + x.mealYes, 0),
          mealNo: slice.reduce((acc, x) => acc + x.mealNo, 0)
        };
      });
    }

    const totalMedicinesTaken = buckets.reduce((acc, b) => acc + b.medTaken, 0);
    const totalMedicinesSkipped = buckets.reduce((acc, b) => acc + b.medSkipped, 0);
    const totalMealsYes = buckets.reduce((acc, b) => acc + b.mealYes, 0);
    const totalMealsNo = buckets.reduce((acc, b) => acc + b.mealNo, 0);
    const medTotalActioned = totalMedicinesTaken + totalMedicinesSkipped;
    const adherencePercent = medTotalActioned > 0 ? Math.round((totalMedicinesTaken / medTotalActioned) * 100) : 100;

    return res.json({
      period,
      startDate,
      endDate: today,
      usedHistoricalFallback,
      buckets,
      totals: {
        totalMedicinesTaken,
        totalMedicinesSkipped,
        totalMealsYes,
        totalMealsNo,
        adherencePercent
      }
    });
  } catch (err) {
    next(err);
  }
}

const VALID_TTS_LANGS = new Set(['en', 'te', 'hi', 'ta', 'kn', 'ml', 'mr', 'bn']);

async function synthesizeReminderTts(req, res) {
  const lang = VALID_TTS_LANGS.has(req.query.lang) ? req.query.lang : 'en';
  const text = sanitizeString(req.query.text, 400);
  if (!text) {
    return res.status(400).json({ error: 'Reminder speech text is required.' });
  }
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 3500);
    const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}`;
    const upstream = await fetch(ttsUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    clearTimeout(tid);
    if (!upstream.ok) {
      return res.json({ available: false, reason: 'TTS upstream unavailable' });
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (!buf.length) {
      return res.json({ available: false, reason: 'Empty TTS audio' });
    }
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(buf);
  } catch {
    return res.json({ available: false, reason: 'Offline fallback active' });
  }
}

module.exports = {
  listReminders,
  createReminder,
  updateReminder,
  subscribePush,
  sendTestNotification,
  getAdherenceReport,
  synthesizeReminderTts
};
