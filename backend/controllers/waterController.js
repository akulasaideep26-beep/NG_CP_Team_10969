const { query } = require('../config/database');
const { formatDateYYYYMMDD } = require('../utils/dateUtils');

async function getWaterIntake(req, res, next) {
  try {
    const today = req.query.date || formatDateYYYYMMDD();
    const rows = await query(
      'SELECT intake_date, glasses_count FROM water_intake WHERE patient_id = ? AND intake_date = ? LIMIT 1',
      [req.patientProfile.id, today]
    );

    return res.json({
      date: today,
      glassesCount: rows.length ? rows[0].glasses_count : 0
    });
  } catch (err) {
    next(err);
  }
}

async function updateWaterIntake(req, res, next) {
  try {
    const today = req.body.date || formatDateYYYYMMDD();
    const delta = Number(req.body.delta);
    const explicitCount = req.body.glassesCount !== undefined ? Number(req.body.glassesCount) : null;

    const existing = await query(
      'SELECT glasses_count FROM water_intake WHERE patient_id = ? AND intake_date = ? LIMIT 1',
      [req.patientProfile.id, today]
    );
    const current = existing.length ? existing[0].glasses_count : 0;

    let nextCount = current;
    if (Number.isInteger(explicitCount) && explicitCount >= 0 && explicitCount <= 30) {
      nextCount = explicitCount;
    } else if (delta === 1 || delta === -1) {
      nextCount = Math.max(0, Math.min(30, current + delta));
    } else {
      return res.status(400).json({ error: 'Provide delta (+1 or -1) or a valid glassesCount.' });
    }

    await query(
      `INSERT INTO water_intake (patient_id, intake_date, glasses_count)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE glasses_count = VALUES(glasses_count)`,
      [req.patientProfile.id, today, nextCount]
    );

    return res.json({
      date: today,
      glassesCount: nextCount,
      message: 'Water intake updated.'
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getWaterIntake, updateWaterIntake };
