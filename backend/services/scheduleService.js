const { query } = require('../config/database');
const { formatDateYYYYMMDD, normalizeTime } = require('../utils/dateUtils');

function extractScheduleSlots(schedule) {
  const slots = [];
  if (schedule.morning_timing) {
    slots.push({ slot: 'morning', time: normalizeTime(schedule.morning_timing) });
  }
  if (schedule.afternoon_timing) {
    slots.push({ slot: 'afternoon', time: normalizeTime(schedule.afternoon_timing) });
  }
  if (schedule.night_timing) {
    slots.push({ slot: 'night', time: normalizeTime(schedule.night_timing) });
  }
  if (!slots.length) {
    slots.push({ slot: 'morning', time: '09:00:00' });
  }
  return slots;
}

function getMealContextForFoodInstruction(foodInstruction, slot) {
  if (foodInstruction === 'Anytime') return 'none';
  if (slot === 'morning') return 'breakfast';
  if (slot === 'afternoon') return 'lunch';
  if (slot === 'night') return 'dinner';
  return 'none';
}

/**
 * Ensures medication_logs and reminders exist for all active schedules on targetDate.
 */
async function syncDailyDosesAndReminders(patientId, targetDate = formatDateYYYYMMDD()) {
  const schedules = await query(
    `SELECT * FROM medication_schedules
     WHERE patient_id = ? AND is_active = 1
       AND start_date <= ?
       AND (end_date IS NULL OR end_date >= ?)`,
    [patientId, targetDate, targetDate]
  );

  for (const sched of schedules) {
    const slots = extractScheduleSlots(sched);
    for (const { slot, time } of slots) {
      await query(
        `INSERT IGNORE INTO medication_logs (patient_id, schedule_id, log_date, dose_slot, scheduled_time, status)
         VALUES (?, ?, ?, ?, ?, 'Pending')`,
        [patientId, sched.id, targetDate, slot, time]
      );

      const existingRem = await query(
        `SELECT id FROM reminders
         WHERE patient_id = ? AND schedule_id = ? AND reminder_date = ? AND reminder_time = ?
         LIMIT 1`,
        [patientId, sched.id, targetDate, time]
      );

      if (!existingRem.length) {
        const medLabel = [sched.medicine_name, sched.strength].filter(Boolean).join(' ');
        const slotTitle = slot.charAt(0).toUpperCase() + slot.slice(1);
        await query(
          `INSERT INTO reminders (patient_id, schedule_id, title, medicine_name, dosage, reminder_date, reminder_time, meal_context, status, sound_enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled', 1)`,
          [
            patientId,
            sched.id,
            `${slotTitle} Medication Reminder`,
            medLabel,
            sched.dosage,
            targetDate,
            time,
            getMealContextForFoodInstruction(sched.food_instruction, slot)
          ]
        );
      }
    }
  }
}

async function getDailyDoses(patientId, targetDate = formatDateYYYYMMDD()) {
  await syncDailyDosesAndReminders(patientId, targetDate);

  const doses = await query(
    `SELECT ml.id, ml.schedule_id, ml.log_date, ml.dose_slot, ml.scheduled_time, ml.status,
            ml.snooze_until, ml.taken_at, ml.skipped_at, ml.notes,
            ms.medicine_name, ms.brand, ms.strength, ms.dosage, ms.frequency,
            ms.food_instruction, ms.doctor_instructions, ms.medicine_info_id,
            COALESCE(ms.image_url, mi.image_url) AS image_url
     FROM medication_logs ml
     INNER JOIN medication_schedules ms ON ms.id = ml.schedule_id
     LEFT JOIN medicine_information mi ON mi.id = ms.medicine_info_id
     WHERE ml.patient_id = ? AND ml.log_date = ? AND ms.is_active = 1
     ORDER BY ml.scheduled_time ASC, ml.id ASC`,
    [patientId, targetDate]
  );

  const missedDoses = doses.filter((d) => d.status === 'Missed').length;
  const skippedDoses = doses.filter((d) => d.status === 'Skipped').length;

  const summary = {
    scheduledDoses: doses.length,
    takenDoses: doses.filter((d) => d.status === 'Taken').length,
    pendingDoses: doses.filter((d) => d.status === 'Pending' || d.status === 'Snoozed').length,
    missedDoses,
    skippedDoses,
    missedOrSkippedDoses: missedDoses + skippedDoses
  };

  return { doses, summary };
}

async function rebuildFutureRemindersForSchedule(schedule) {
  const today = formatDateYYYYMMDD();
  // Remove future pending/snoozed reminders & logs for this schedule before recreating at new timings
  await query(
    `DELETE FROM medication_logs WHERE schedule_id = ? AND log_date >= ? AND status IN ('Pending', 'Snoozed')`,
    [schedule.id, today]
  );
  await query(
    `DELETE FROM reminders WHERE schedule_id = ? AND reminder_date >= ? AND status IN ('Scheduled', 'Snoozed')`,
    [schedule.id, today]
  );

  if (schedule.is_active && schedule.start_date <= today && (!schedule.end_date || schedule.end_date >= today)) {
    await syncDailyDosesAndReminders(schedule.patient_id, today);
  }
}

module.exports = {
  extractScheduleSlots,
  syncDailyDosesAndReminders,
  getDailyDoses,
  rebuildFutureRemindersForSchedule
};
