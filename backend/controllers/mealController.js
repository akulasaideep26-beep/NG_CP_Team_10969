const { query } = require('../config/database');
const { formatDateYYYYMMDD, addDays } = require('../utils/dateUtils');
const { VALID_MEAL_TYPES, VALID_MEAL_STATUSES, parsePositiveInt } = require('../utils/validators');

async function ensureMealsForDate(patientId, dateStr) {
  for (const meal of VALID_MEAL_TYPES) {
    await query(
      `INSERT IGNORE INTO meal_checkins (patient_id, checkin_date, meal_type, status)
       VALUES (?, ?, ?, 'Pending')`,
      [patientId, dateStr, meal]
    );
  }
}

async function getMeals(req, res, next) {
  try {
    const patient = req.patientProfile;
    const today = req.query.date || formatDateYYYYMMDD();
    await ensureMealsForDate(patient.id, today);

    const todayMeals = await query(
      `SELECT id, checkin_date, meal_type, status, responded_at
       FROM meal_checkins
       WHERE patient_id = ? AND checkin_date = ?
       ORDER BY FIELD(meal_type, 'breakfast', 'lunch', 'snacks', 'dinner')`,
      [patient.id, today]
    );

    const startDate = addDays(today, -6);
    const historyRows = await query(
      `SELECT id, checkin_date, meal_type, status
       FROM meal_checkins
       WHERE patient_id = ? AND checkin_date BETWEEN ? AND ?
       ORDER BY checkin_date DESC, FIELD(meal_type, 'breakfast', 'lunch', 'snacks', 'dinner')`,
      [patient.id, startDate, today]
    );

    // Group 7-day history by date; unanswered dates remain Pending (never auto-marked No)
    const historyMap = new Map();
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, -i);
      historyMap.set(d, {
        date: d,
        breakfast: 'Pending',
        lunch: 'Pending',
        snacks: 'Pending',
        dinner: 'Pending'
      });
    }

    for (const row of historyRows) {
      if (historyMap.has(row.checkin_date)) {
        historyMap.get(row.checkin_date)[row.meal_type] = row.status;
      }
    }

    return res.json({
      date: today,
      todayMeals,
      sevenDayHistory: [...historyMap.values()]
    });
  } catch (err) {
    next(err);
  }
}

async function upsertMealCheckin(req, res, next) {
  try {
    const patient = req.patientProfile;
    const mealType = String(req.body.mealType || req.body.meal_type || '').toLowerCase();
    const status = req.body.status;
    const checkinDate = req.body.checkinDate || req.body.checkin_date || formatDateYYYYMMDD();

    if (!VALID_MEAL_TYPES.includes(mealType)) {
      return res.status(400).json({ error: 'Invalid meal type. Must be breakfast, lunch, snacks, or dinner.' });
    }
    if (!VALID_MEAL_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be Yes, No, or Pending.' });
    }

    const respondedAt = status === 'Pending' ? null : new Date().toISOString().slice(0, 19).replace('T', ' ');

    await query(
      `INSERT INTO meal_checkins (patient_id, checkin_date, meal_type, status, responded_at, updated_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE status = VALUES(status), responded_at = VALUES(responded_at), updated_by_user_id = VALUES(updated_by_user_id)`,
      [patient.id, checkinDate, mealType, status, respondedAt, req.user.id]
    );

    const rows = await query(
      'SELECT id, checkin_date, meal_type, status, responded_at FROM meal_checkins WHERE patient_id = ? AND checkin_date = ? AND meal_type = ? LIMIT 1',
      [patient.id, checkinDate, mealType]
    );

    return res.json({
      message: `${mealType} marked as ${status}.`,
      mealCheckin: rows[0]
    });
  } catch (err) {
    next(err);
  }
}

async function updateMealCheckinById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid meal check-in ID.' });

    const status = req.body.status;
    if (!VALID_MEAL_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be Yes, No, or Pending.' });
    }

    const existing = await query('SELECT * FROM meal_checkins WHERE id = ? AND patient_id = ? LIMIT 1', [
      id,
      req.patientProfile.id
    ]);
    if (!existing.length) {
      return res.status(404).json({ error: 'Meal check-in record not found.' });
    }

    const respondedAt = status === 'Pending' ? null : new Date().toISOString().slice(0, 19).replace('T', ' ');
    await query(
      'UPDATE meal_checkins SET status = ?, responded_at = ?, updated_by_user_id = ? WHERE id = ?',
      [status, respondedAt, req.user.id, id]
    );

    const updated = await query('SELECT id, checkin_date, meal_type, status, responded_at FROM meal_checkins WHERE id = ? LIMIT 1', [id]);
    return res.json({
      message: 'Meal status updated.',
      mealCheckin: updated[0]
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getMeals,
  upsertMealCheckin,
  updateMealCheckinById
};
