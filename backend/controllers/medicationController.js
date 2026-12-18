const { query } = require('../config/database');
const { formatDateYYYYMMDD, getNowSqlDatetime, addDays, normalizeTime } = require('../utils/dateUtils');
const { getDailyDoses, rebuildFutureRemindersForSchedule } = require('../services/scheduleService');
const { VALID_FOOD_INSTRUCTIONS, sanitizeString, parsePositiveInt } = require('../utils/validators');

async function matchMedicineInfoId(medicineName, extra = {}) {
  if (!medicineName) return null;
  const cleanName = medicineName.trim();
  const rows = await query(
    `SELECT id, image_url FROM medicine_information
     WHERE LOWER(medicine_name) = LOWER(?) OR LOWER(generic_name) = LOWER(?)
     LIMIT 1`,
    [cleanName, cleanName]
  );
  if (rows.length) {
    if (extra.imageUrl && !rows[0].image_url) {
      await query('UPDATE medicine_information SET image_url = ? WHERE id = ?', [extra.imageUrl, rows[0].id]);
    }
    return rows[0].id;
  }

  // If scanned packaging supplied clinical details for an unlisted medicine, create a reference entry
  if (extra.uses || extra.foodInfo || extra.commonSideEffects || extra.importantPrecautions) {
    const ins = await query(
      `INSERT INTO medicine_information (
         medicine_name, generic_name, brand_examples, standard_strengths, medicine_category,
         general_uses, common_side_effects, important_precautions, food_interactions,
         storage_instructions, trusted_source, image_url, is_verified
       ) VALUES (?, ?, ?, ?, 'Scanned Medicine Reference', ?, ?, ?, ?, ?, 'Scanned Packaging / Label Reference', ?, 1)`,
      [
        cleanName,
        cleanName,
        sanitizeString(extra.brand, 255) || 'Standard Generic',
        sanitizeString(extra.strength, 150) || 'As prescribed',
        sanitizeString(extra.uses, 1000) || 'Verify therapeutic uses with your doctor or pharmacist.',
        sanitizeString(extra.commonSideEffects, 1000) || 'Refer to package insert for side effects.',
        sanitizeString(extra.importantPrecautions, 1000) || 'Verify strength and expiry date before taking.',
        sanitizeString(extra.foodInfo, 1000) || 'Follow prescription meal timing instructions.',
        sanitizeString(extra.storageInstructions, 500) || 'Store in a cool, dry place away from sunlight and moisture.',
        sanitizeString(extra.imageUrl, 500)
      ]
    );
    return ins.insertId;
  }

  return null;
}

async function listMedications(req, res, next) {
  try {
    const patient = req.patientProfile;
    const date = req.query.date || formatDateYYYYMMDD();

    const schedules = await query(
      `SELECT ms.*, mi.medicine_category, mi.trusted_source,
              COALESCE(ms.image_url, mi.image_url) AS resolved_image_url
       FROM medication_schedules ms
       LEFT JOIN medicine_information mi ON mi.id = ms.medicine_info_id
       WHERE ms.patient_id = ? AND ms.is_active = 1
       ORDER BY ms.created_at DESC`,
      [patient.id]
    );

    const daily = await getDailyDoses(patient.id, date);

    return res.json({
      date,
      schedules,
      dailyDoses: daily.doses,
      summary: daily.summary
    });
  } catch (err) {
    next(err);
  }
}

async function createMedication(req, res, next) {
  try {
    const patient = req.patientProfile;
    const medicineName = sanitizeString(req.body.medicineName || req.body.medicine_name, 150);
    const brand = sanitizeString(req.body.brand, 150);
    const strength = sanitizeString(req.body.strength, 80);
    const dosage = sanitizeString(req.body.dosage, 100);
    const frequency = sanitizeString(req.body.frequency, 100) || 'Once Daily';
    const morningTiming = normalizeTime(req.body.morningTiming || req.body.morning_timing);
    const afternoonTiming = normalizeTime(req.body.afternoonTiming || req.body.afternoon_timing);
    const nightTiming = normalizeTime(req.body.nightTiming || req.body.night_timing);
    const foodInstruction = VALID_FOOD_INSTRUCTIONS.includes(req.body.foodInstruction || req.body.food_instruction)
      ? (req.body.foodInstruction || req.body.food_instruction)
      : 'After Food';
    const durationDays = req.body.durationDays || req.body.duration_days ? parsePositiveInt(req.body.durationDays || req.body.duration_days) : null;
    const startDate = req.body.startDate || req.body.start_date || formatDateYYYYMMDD();
    let endDate = req.body.endDate || req.body.end_date || null;
    const doctorInstructions = sanitizeString(req.body.doctorInstructions || req.body.doctor_instructions, 1000);
    const imageUrl = sanitizeString(req.body.imageUrl || req.body.image_url, 500);

    if (!medicineName || !dosage) {
      return res.status(400).json({ error: 'Medicine name and dosage are required.' });
    }
    if (!morningTiming && !afternoonTiming && !nightTiming) {
      return res.status(400).json({ error: 'Please specify at least one timing (Morning, Afternoon, or Night).' });
    }
    if (!endDate && durationDays) {
      endDate = addDays(startDate, durationDays);
    }

    const medicineInfoId = parsePositiveInt(req.body.medicineInfoId || req.body.medicine_info_id) ||
      (await matchMedicineInfoId(medicineName, {
        brand,
        strength,
        imageUrl,
        uses: req.body.uses,
        foodInfo: req.body.foodInfo,
        commonSideEffects: req.body.commonSideEffects,
        importantPrecautions: req.body.importantPrecautions,
        storageInstructions: req.body.storageInstructions
      }));

    const result = await query(
      `INSERT INTO medication_schedules (
         patient_id, medicine_info_id, medicine_name, brand, strength, dosage, frequency,
         morning_timing, afternoon_timing, night_timing, food_instruction, duration_days,
         start_date, end_date, doctor_instructions, image_url, is_active
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        patient.id, medicineInfoId, medicineName, brand, strength, dosage, frequency,
        morningTiming, afternoonTiming, nightTiming, foodInstruction, durationDays,
        startDate, endDate, doctorInstructions, imageUrl
      ]
    );

    const createdRows = await query('SELECT * FROM medication_schedules WHERE id = ? LIMIT 1', [result.insertId]);
    await rebuildFutureRemindersForSchedule(createdRows[0]);

    return res.status(201).json({
      message: 'Medication schedule saved.',
      medication: createdRows[0]
    });
  } catch (err) {
    next(err);
  }
}

async function updateMedication(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid medication schedule ID.' });

    const existing = await query(
      'SELECT * FROM medication_schedules WHERE id = ? AND patient_id = ? LIMIT 1',
      [id, req.patientProfile.id]
    );
    if (!existing.length) {
      return res.status(404).json({ error: 'Medication schedule not found.' });
    }

    const current = existing[0];
    const medicineName = sanitizeString(req.body.medicineName ?? req.body.medicine_name ?? current.medicine_name, 150);
    const brand = sanitizeString(req.body.brand !== undefined ? req.body.brand : current.brand, 150);
    const strength = sanitizeString(req.body.strength !== undefined ? req.body.strength : current.strength, 80);
    const dosage = sanitizeString(req.body.dosage ?? current.dosage, 100);
    const frequency = sanitizeString(req.body.frequency ?? current.frequency, 100);
    const morningTiming = req.body.morningTiming !== undefined || req.body.morning_timing !== undefined
      ? normalizeTime(req.body.morningTiming ?? req.body.morning_timing)
      : current.morning_timing;
    const afternoonTiming = req.body.afternoonTiming !== undefined || req.body.afternoon_timing !== undefined
      ? normalizeTime(req.body.afternoonTiming ?? req.body.afternoon_timing)
      : current.afternoon_timing;
    const nightTiming = req.body.nightTiming !== undefined || req.body.night_timing !== undefined
      ? normalizeTime(req.body.nightTiming ?? req.body.night_timing)
      : current.night_timing;
    const foodRaw = req.body.foodInstruction || req.body.food_instruction || current.food_instruction;
    const foodInstruction = VALID_FOOD_INSTRUCTIONS.includes(foodRaw) ? foodRaw : current.food_instruction;
    const durationDays = req.body.durationDays !== undefined || req.body.duration_days !== undefined
      ? parsePositiveInt(req.body.durationDays ?? req.body.duration_days)
      : current.duration_days;
    const startDate = req.body.startDate || req.body.start_date || current.start_date;
    let endDate = req.body.endDate !== undefined || req.body.end_date !== undefined
      ? (req.body.endDate ?? req.body.end_date)
      : current.end_date;
    if (!endDate && durationDays) {
      endDate = addDays(startDate, durationDays);
    }
    const doctorInstructions = sanitizeString(
      req.body.doctorInstructions !== undefined || req.body.doctor_instructions !== undefined
        ? (req.body.doctorInstructions ?? req.body.doctor_instructions)
        : current.doctor_instructions,
      1000
    );

    const imageUrl = sanitizeString(
      req.body.imageUrl !== undefined || req.body.image_url !== undefined
        ? (req.body.imageUrl ?? req.body.image_url)
        : current.image_url,
      500
    );

    if (!medicineName || !dosage || (!morningTiming && !afternoonTiming && !nightTiming)) {
      return res.status(400).json({ error: 'Medicine name, dosage, and at least one timing are required.' });
    }

    const medicineInfoId = await matchMedicineInfoId(medicineName);

    await query(
      `UPDATE medication_schedules
       SET medicine_info_id = ?, medicine_name = ?, brand = ?, strength = ?, dosage = ?, frequency = ?,
           morning_timing = ?, afternoon_timing = ?, night_timing = ?, food_instruction = ?,
           duration_days = ?, start_date = ?, end_date = ?, doctor_instructions = ?, image_url = ?
       WHERE id = ? AND patient_id = ?`,
      [
        medicineInfoId, medicineName, brand, strength, dosage, frequency,
        morningTiming, afternoonTiming, nightTiming, foodInstruction,
        durationDays, startDate, endDate || null, doctorInstructions, imageUrl,
        id, req.patientProfile.id
      ]
    );

    const updated = await query('SELECT * FROM medication_schedules WHERE id = ? LIMIT 1', [id]);
    await rebuildFutureRemindersForSchedule(updated[0]);

    return res.json({
      message: 'Medication schedule updated.',
      medication: updated[0]
    });
  } catch (err) {
    next(err);
  }
}

async function deleteMedication(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid medication schedule ID.' });

    const existing = await query(
      'SELECT id FROM medication_schedules WHERE id = ? AND patient_id = ? LIMIT 1',
      [id, req.patientProfile.id]
    );
    if (!existing.length) {
      return res.status(404).json({ error: 'Medication schedule not found.' });
    }

    await query('DELETE FROM medication_schedules WHERE id = ? AND patient_id = ?', [id, req.patientProfile.id]);

    return res.json({ message: 'Medication schedule deleted.' });
  } catch (err) {
    next(err);
  }
}

async function logDoseAction(req, res, next) {
  try {
    const logId = parsePositiveInt(req.params.id || req.body.logId);
    const scheduleId = parsePositiveInt(req.body.scheduleId);
    const action = String(req.body.action || req.body.status || '').toLowerCase();

    const statusMap = {
      taken: 'Taken',
      undo: 'Pending',
      pending: 'Pending',
      snooze: 'Snoozed',
      snoozed: 'Snoozed',
      skip: 'Skipped',
      skipped: 'Skipped',
      missed: 'Missed'
    };

    const nextStatus = statusMap[action];
    if (!nextStatus) {
      return res.status(400).json({ error: 'Invalid dose action. Allowed: taken, undo, snooze, skip, missed.' });
    }

    let logRow = null;
    if (logId) {
      const rows = await query('SELECT * FROM medication_logs WHERE id = ? AND patient_id = ? LIMIT 1', [
        logId,
        req.patientProfile.id
      ]);
      if (rows.length) logRow = rows[0];
    } else if (scheduleId) {
      const today = req.body.logDate || formatDateYYYYMMDD();
      const scheduledTime = normalizeTime(req.body.scheduledTime) || '09:00:00';
      const rows = await query(
        'SELECT * FROM medication_logs WHERE schedule_id = ? AND patient_id = ? AND log_date = ? AND scheduled_time = ? LIMIT 1',
        [scheduleId, req.patientProfile.id, today, scheduledTime]
      );
      if (rows.length) logRow = rows[0];
    }

    if (!logRow) {
      return res.status(404).json({ error: 'Dose log entry not found.' });
    }

    const snoozeMinutes = parsePositiveInt(req.body.snoozeMinutes) || 10;
    const takenAt = nextStatus === 'Taken' ? getNowSqlDatetime() : null;
    const skippedAt = nextStatus === 'Skipped' ? getNowSqlDatetime() : null;
    const snoozeUntil = nextStatus === 'Snoozed'
      ? getNowSqlDatetime(new Date(Date.now() + snoozeMinutes * 60 * 1000))
      : null;

    await query(
      `UPDATE medication_logs
       SET status = ?, taken_at = ?, skipped_at = ?, snooze_until = ?, logged_by_user_id = ?
       WHERE id = ? AND patient_id = ?`,
      [nextStatus, takenAt, skippedAt, snoozeUntil, req.user.id, logRow.id, req.patientProfile.id]
    );

    const remStatusMap = {
      Taken: 'Taken',
      Pending: 'Scheduled',
      Snoozed: 'Snoozed',
      Skipped: 'Skipped',
      Missed: 'Missed'
    };

    await query(
      `UPDATE reminders
       SET status = ?, snoozed_until = ?, snooze_until = ?, skipped_at = ?
       WHERE patient_id = ? AND schedule_id = ? AND reminder_date = ? AND reminder_time = ?`,
      [
        remStatusMap[nextStatus],
        snoozeUntil,
        snoozeUntil,
        skippedAt,
        req.patientProfile.id,
        logRow.schedule_id,
        logRow.log_date,
        logRow.scheduled_time
      ]
    );

    if (nextStatus !== 'Pending') {
      const schedInfo = await query(
        'SELECT medicine_name, strength, dosage FROM medication_schedules WHERE id = ? LIMIT 1',
        [logRow.schedule_id]
      );
      const medName = schedInfo.length
        ? [schedInfo[0].medicine_name, schedInfo[0].strength].filter(Boolean).join(' ')
        : 'Medication';
      const medDosage = schedInfo.length ? schedInfo[0].dosage : '';
      const schedTimeHHMM = String(logRow.scheduled_time).slice(0, 5);
      await query(
        `INSERT INTO notifications (user_id, patient_id, notification_type, title, body, medicine_name, dosage, scheduled_time, delivery_channel, delivery_status, action_taken, is_read)
         VALUES (?, ?, 'medication', ?, ?, ?, ?, ?, 'in_app', 'actioned', ?, 1)`,
        [
          req.user.id,
          req.patientProfile.id,
          `Dose ${nextStatus}: ${medName}`,
          `${medName} scheduled for ${schedTimeHHMM} was marked ${nextStatus}.`,
          medName,
          medDosage,
          schedTimeHHMM,
          nextStatus.toLowerCase()
        ]
      );
    }

    const updated = await query('SELECT * FROM medication_logs WHERE id = ? LIMIT 1', [logRow.id]);

    return res.json({
      message: `Dose marked as ${nextStatus}.`,
      doseLog: updated[0]
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listMedications,
  createMedication,
  updateMedication,
  deleteMedication,
  logDoseAction
};
