const { query } = require('../config/database');
const { VALID_LANGUAGES, VALID_THEMES, VALID_VIEW_MODES } = require('../utils/validators');
const { normalizeTime } = require('../utils/dateUtils');

const DEFAULT_MEAL_TIMES = {
  breakfast: '08:00',
  lunch: '13:00',
  snacks: '17:00',
  dinner: '20:00'
};

function parseMealTimes(raw) {
  if (!raw) return { ...DEFAULT_MEAL_TIMES };
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      breakfast: normalizeTime(obj.breakfast)?.slice(0, 5) || DEFAULT_MEAL_TIMES.breakfast,
      lunch: normalizeTime(obj.lunch)?.slice(0, 5) || DEFAULT_MEAL_TIMES.lunch,
      snacks: normalizeTime(obj.snacks)?.slice(0, 5) || DEFAULT_MEAL_TIMES.snacks,
      dinner: normalizeTime(obj.dinner)?.slice(0, 5) || DEFAULT_MEAL_TIMES.dinner
    };
  } catch {
    return { ...DEFAULT_MEAL_TIMES };
  }
}

async function getSettings(req, res, next) {
  try {
    const rows = await query('SELECT * FROM user_preferences WHERE user_id = ? LIMIT 1', [req.user.id]);
    const prefs = rows.length
      ? rows[0]
      : {
          theme: 'soft-lavender',
          language: req.user.preferred_language || 'en',
          view_mode: 'desktop',
          sound_alerts_enabled: 1,
          sound_tone: 'gentle_chime',
          alarm_volume: 80,
          meal_times: null,
          voice_over_enabled: 1,
          push_notifications_enabled: 1
        };

    return res.json({
      settings: {
        theme: prefs.theme,
        language: prefs.language,
        viewMode: prefs.view_mode,
        soundAlertsEnabled: prefs.sound_alerts_enabled !== 0,
        soundTone: prefs.sound_tone,
        alarmVolume: prefs.alarm_volume ?? 80,
        mealTimes: parseMealTimes(prefs.meal_times),
        voiceOverEnabled: prefs.voice_over_enabled !== 0,
        pushNotificationsEnabled: prefs.push_notifications_enabled !== 0
      },
      account: {
        fullName: req.user.full_name,
        email: req.user.email,
        phoneNumber: req.user.phone_number,
        role: req.user.role
      }
    });
  } catch (err) {
    next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const existingRows = await query('SELECT * FROM user_preferences WHERE user_id = ? LIMIT 1', [req.user.id]);
    const current = existingRows.length
      ? existingRows[0]
      : {
          theme: 'soft-lavender',
          language: 'en',
          view_mode: 'desktop',
          sound_alerts_enabled: 1,
          sound_tone: 'gentle_chime',
          alarm_volume: 80,
          meal_times: null,
          voice_over_enabled: 1,
          push_notifications_enabled: 1
        };

    const theme = VALID_THEMES.includes(req.body.theme) ? req.body.theme : current.theme;
    const language = VALID_LANGUAGES.includes(req.body.language) ? req.body.language : current.language;
    const viewMode = VALID_VIEW_MODES.includes(req.body.viewMode) ? req.body.viewMode : current.view_mode;
    const soundAlertsEnabled =
      req.body.soundAlertsEnabled !== undefined ? (req.body.soundAlertsEnabled ? 1 : 0) : current.sound_alerts_enabled;
    const soundTone = ['gentle_chime', 'soft_bell', 'calm_pulse'].includes(req.body.soundTone)
      ? req.body.soundTone
      : current.sound_tone;
    const rawVolume = req.body.alarmVolume !== undefined ? Number(req.body.alarmVolume) : (current.alarm_volume ?? 80);
    const alarmVolume = Number.isFinite(rawVolume) ? Math.max(0, Math.min(100, Math.round(rawVolume))) : 80;
    const currentMealTimes = parseMealTimes(current.meal_times);
    const mealTimes = req.body.mealTimes
      ? parseMealTimes({ ...currentMealTimes, ...req.body.mealTimes })
      : currentMealTimes;
    const voiceOverEnabled =
      req.body.voiceOverEnabled !== undefined
        ? (req.body.voiceOverEnabled ? 1 : 0)
        : (current.voice_over_enabled !== 0 ? 1 : 0);
    const pushNotificationsEnabled =
      req.body.pushNotificationsEnabled !== undefined
        ? (req.body.pushNotificationsEnabled ? 1 : 0)
        : current.push_notifications_enabled;

    await query(
      `INSERT INTO user_preferences (
         user_id, theme, language, view_mode, sound_alerts_enabled, sound_tone, alarm_volume, meal_times, voice_over_enabled, push_notifications_enabled
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE theme = VALUES(theme), language = VALUES(language), view_mode = VALUES(view_mode),
         sound_alerts_enabled = VALUES(sound_alerts_enabled), sound_tone = VALUES(sound_tone),
         alarm_volume = VALUES(alarm_volume), meal_times = VALUES(meal_times),
         voice_over_enabled = VALUES(voice_over_enabled),
         push_notifications_enabled = VALUES(push_notifications_enabled)`,
      [
        req.user.id,
        theme,
        language,
        viewMode,
        soundAlertsEnabled,
        soundTone,
        alarmVolume,
        JSON.stringify(mealTimes),
        voiceOverEnabled,
        pushNotificationsEnabled
      ]
    );

    await query('UPDATE users SET preferred_language = ? WHERE id = ?', [language, req.user.id]);
    if (req.user.role === 'patient') {
      await query('UPDATE patient_profiles SET preferred_language = ? WHERE user_id = ?', [language, req.user.id]);
    }

    return res.json({
      message: 'Preferences saved.',
      settings: {
        theme,
        language,
        viewMode,
        soundAlertsEnabled: soundAlertsEnabled !== 0,
        soundTone,
        alarmVolume,
        mealTimes,
        voiceOverEnabled: voiceOverEnabled !== 0,
        pushNotificationsEnabled: pushNotificationsEnabled !== 0
      }
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getSettings, updateSettings };
