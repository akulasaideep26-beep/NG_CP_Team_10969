const { query } = require('../config/database');
const { formatDateYYYYMMDD } = require('../utils/dateUtils');
const { getDailyDoses } = require('../services/scheduleService');

async function ensureTodayMeals(patientId, today) {
  const meals = ['breakfast', 'lunch', 'snacks', 'dinner'];
  for (const meal of meals) {
    await query(
      `INSERT IGNORE INTO meal_checkins (patient_id, checkin_date, meal_type, status)
       VALUES (?, ?, ?, 'Pending')`,
      [patientId, today, meal]
    );
  }
}

async function getDashboard(req, res, next) {
  try {
    const patient = req.patientProfile;
    const today = formatDateYYYYMMDD();
    const perms = req.accessPermissions;

    let doses = [];
    let summary = { scheduledDoses: 0, takenDoses: 0, pendingDoses: 0, missedDoses: 0, skippedDoses: 0, missedOrSkippedDoses: 0 };

    if (perms.can_view_medications || perms.can_view_dose_status) {
      const daily = await getDailyDoses(patient.id, today);
      doses = daily.doses;
      summary = daily.summary;
    }

    let todayMeals = [];
    if (perms.can_view_meal_checkins) {
      await ensureTodayMeals(patient.id, today);
      todayMeals = await query(
        `SELECT id, meal_type, status, responded_at, checkin_date
         FROM meal_checkins
         WHERE patient_id = ? AND checkin_date = ?
         ORDER BY FIELD(meal_type, 'breakfast', 'lunch', 'snacks', 'dinner')`,
        [patient.id, today]
      );
    }

    let upcomingReminders = [];
    if (perms.can_view_reminders) {
      upcomingReminders = await query(
        `SELECT r.id, r.schedule_id, r.title, r.medicine_name, r.dosage, r.reminder_date, r.reminder_time,
                r.meal_context, r.status, r.snoozed_until, r.snooze_until,
                ms.food_instruction, ms.strength, ms.brand,
                COALESCE(ms.image_url, mi.image_url) AS image_url
         FROM reminders r
         LEFT JOIN medication_schedules ms ON ms.id = r.schedule_id
         LEFT JOIN medicine_information mi ON mi.id = ms.medicine_info_id
         WHERE r.patient_id = ? AND r.reminder_date = ? AND r.status IN ('Scheduled', 'Snoozed')
         ORDER BY r.reminder_time ASC
         LIMIT 5`,
        [patient.id, today]
      );
    }

    const waterRows = await query(
      'SELECT glasses_count FROM water_intake WHERE patient_id = ? AND intake_date = ? LIMIT 1',
      [patient.id, today]
    );

    return res.json({
      date: today,
      patient: {
        id: patient.id,
        fullName: patient.full_name,
        age: patient.age,
        knownHealthConditions: patient.known_health_conditions
      },
      permissions: perms,
      summary,
      todaysDoses: doses,
      todaysMeals: todayMeals,
      upcomingReminders,
      waterGlasses: waterRows.length ? waterRows[0].glasses_count : 0
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getDashboard };
