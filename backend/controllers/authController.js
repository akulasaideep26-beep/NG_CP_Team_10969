const { query, pool } = require('../config/database');
const { hashPassword, verifyPassword, generateResetToken, hashToken } = require('../utils/crypto');
const { COOKIE_NAME, signAuthToken } = require('../middleware/auth');
const {
  VALID_LANGUAGES,
  isValidEmail,
  isValidPhone,
  isStrongEnoughPassword,
  sanitizeString
} = require('../utils/validators');

function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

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
      breakfast: obj.breakfast || DEFAULT_MEAL_TIMES.breakfast,
      lunch: obj.lunch || DEFAULT_MEAL_TIMES.lunch,
      snacks: obj.snacks || DEFAULT_MEAL_TIMES.snacks,
      dinner: obj.dinner || DEFAULT_MEAL_TIMES.dinner
    };
  } catch {
    return { ...DEFAULT_MEAL_TIMES };
  }
}

async function getUserWithPreferences(userId) {
  const users = await query(
    `SELECT u.id, u.full_name, u.email, u.phone_number, u.role, u.age, u.preferred_language, u.avatar_url,
            up.theme, up.language, up.view_mode, up.sound_alerts_enabled, up.sound_tone,
            up.alarm_volume, up.meal_times, up.voice_over_enabled, up.push_notifications_enabled
     FROM users u
     LEFT JOIN user_preferences up ON up.user_id = u.id
     WHERE u.id = ? LIMIT 1`,
    [userId]
  );
  if (!users.length) return null;
  const u = users[0];

  let patientProfileId = null;
  let assignedPatients = [];

  if (u.role === 'patient') {
    const pp = await query('SELECT id FROM patient_profiles WHERE user_id = ? LIMIT 1', [u.id]);
    patientProfileId = pp.length ? pp[0].id : null;
  } else if (u.role === 'caregiver') {
    assignedPatients = await query(
      `SELECT pp.id AS patient_id, pp.full_name, pp.age, cpa.can_view_medications, cpa.can_view_dose_status,
              cpa.can_view_meal_checkins, cpa.can_view_reminders, cpa.can_manage_schedules
       FROM caregiver_profiles cp
       INNER JOIN caregiver_patient_access cpa ON cpa.caregiver_profile_id = cp.id
       INNER JOIN patient_profiles pp ON pp.id = cpa.patient_id
       WHERE cp.caregiver_user_id = ? AND cpa.access_status = 'active'`,
      [u.id]
    );
  }

  return {
    id: u.id,
    fullName: u.full_name,
    email: u.email,
    phoneNumber: u.phone_number,
    role: u.role,
    age: u.age,
    avatarUrl: u.avatar_url || null,
    patientProfileId,
    assignedPatients,
    preferences: {
      theme: u.theme || 'soft-lavender',
      language: u.language || u.preferred_language || 'en',
      viewMode: u.view_mode || 'desktop',
      soundAlertsEnabled: u.sound_alerts_enabled !== 0,
      soundTone: u.sound_tone || 'gentle_chime',
      alarmVolume: u.alarm_volume ?? 80,
      mealTimes: parseMealTimes(u.meal_times),
      voiceOverEnabled: u.voice_over_enabled !== 0,
      pushNotificationsEnabled: u.push_notifications_enabled !== 0
    }
  };
}

async function register(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const fullName = sanitizeString(req.body.fullName || req.body.full_name, 150);
    const email = sanitizeString(req.body.email, 190)?.toLowerCase();
    const phoneNumber = sanitizeString(req.body.phoneNumber || req.body.phone_number, 30);
    const password = req.body.password;
    const role = req.body.role === 'caregiver' ? 'caregiver' : 'patient';
    const ageRaw = req.body.age ? Number(req.body.age) : null;
    const preferredLanguage = VALID_LANGUAGES.includes(req.body.preferredLanguage || req.body.preferred_language)
      ? (req.body.preferredLanguage || req.body.preferred_language)
      : 'en';

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Please enter a valid full name.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!isValidPhone(phoneNumber)) {
      return res.status(400).json({ error: 'Please enter a valid phone number.' });
    }
    if (!isStrongEnoughPassword(password)) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }
    if (ageRaw !== null && (!Number.isInteger(ageRaw) || ageRaw < 1 || ageRaw > 120)) {
      return res.status(400).json({ error: 'Age must be between 1 and 120.' });
    }

    const existing = await query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (existing.length) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await hashPassword(password);

    await conn.beginTransaction();

    const [userResult] = await conn.execute(
      `INSERT INTO users (full_name, email, phone_number, password_hash, role, age, preferred_language)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [fullName, email, phoneNumber, passwordHash, role, ageRaw, preferredLanguage]
    );
    const userId = userResult.insertId;

    await conn.execute(
      `INSERT INTO user_preferences (user_id, theme, language, view_mode, sound_alerts_enabled, sound_tone, push_notifications_enabled)
       VALUES (?, 'soft-lavender', ?, 'desktop', 1, 'gentle_chime', 1)`,
      [userId, preferredLanguage]
    );

    if (role === 'patient') {
      await conn.execute(
        `INSERT INTO patient_profiles (user_id, full_name, age, contact_number, email, preferred_language)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, fullName, ageRaw, phoneNumber, email, preferredLanguage]
      );
    } else {
      // If a patient previously added this caregiver email, link their caregiver_profiles automatically
      await conn.execute(
        `UPDATE caregiver_profiles SET caregiver_user_id = ? WHERE LOWER(email) = ? AND caregiver_user_id IS NULL`,
        [userId, email]
      );
    }

    await conn.commit();

    const userPayload = await getUserWithPreferences(userId);
    const token = signAuthToken({ id: userId, email, role, full_name: fullName });
    setAuthCookie(res, token);

    return res.status(201).json({
      message: 'Registration successful.',
      token,
      user: userPayload
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

async function findUserByEmailOrPhone(identifier) {
  const cleaned = sanitizeString(identifier, 190);
  if (!cleaned) return null;
  if (isValidEmail(cleaned.toLowerCase())) {
    const rows = await query('SELECT * FROM users WHERE email = ? LIMIT 1', [cleaned.toLowerCase()]);
    return rows[0] || null;
  }
  if (isValidPhone(cleaned)) {
    const digits = cleaned.replace(/\D/g, '');
    if (!digits || digits.length < 7) return null;
    const last10 = digits.length > 10 ? digits.slice(-10) : digits;
    const rows = await query(
      `SELECT * FROM users
       WHERE REPLACE(REPLACE(REPLACE(REPLACE(phone_number, ' ', ''), '-', ''), '+', ''), '(', '') = ?
          OR RIGHT(REPLACE(REPLACE(REPLACE(REPLACE(phone_number, ' ', ''), '-', ''), '+', ''), '(', ''), 10) = ?
       LIMIT 1`,
      [digits, last10]
    );
    return rows[0] || null;
  }
  return null;
}

async function login(req, res, next) {
  try {
    const identifier = sanitizeString(req.body.email || req.body.identifier || req.body.phone, 190);
    const password = req.body.password;
    const requestedRoleRaw = req.body.role || req.body.selectedRole;
    const requestedRole = requestedRoleRaw ? String(requestedRoleRaw).toLowerCase() : null;

    if ((!isValidEmail(identifier?.toLowerCase()) && !isValidPhone(identifier)) || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email or phone and password are required.' });
    }
    if (requestedRole && !['patient', 'caregiver'].includes(requestedRole)) {
      return res.status(400).json({ error: 'Invalid login role selected.' });
    }

    const user = await findUserByEmailOrPhone(identifier);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: 'This account has been deactivated.' });
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (requestedRole && user.role !== requestedRole) {
      const expectedLabel = user.role === 'caregiver' ? 'Caregiver Login' : 'Patient Login';
      return res.status(403).json({
        error: `This account is registered as a ${user.role}. Please switch to ${expectedLabel} to sign in.`
      });
    }

    await query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);

    const userPayload = await getUserWithPreferences(user.id);
    const token = signAuthToken({
      ...user,
      patientProfileId: userPayload?.patientProfileId || null
    });
    setAuthCookie(res, token);

    return res.json({
      message: 'Login successful.',
      token,
      user: userPayload
    });
  } catch (err) {
    next(err);
  }
}

async function logout(_req, res) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'lax' });
  return res.json({ message: 'Logged out securely.' });
}

async function me(req, res, next) {
  try {
    const userPayload = await getUserWithPreferences(req.user.id);
    return res.json({ user: userPayload });
  } catch (err) {
    next(err);
  }
}

async function forgotPassword(req, res, next) {
  try {
    const email = sanitizeString(req.body.email, 190)?.toLowerCase();
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    const users = await query('SELECT id, email FROM users WHERE email = ? LIMIT 1', [email]);
    if (!users.length) {
      return res.json({
        message: 'If an account matches that email, password reset instructions are ready.',
        emailConfigured: false
      });
    }

    const rawToken = generateResetToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const expiresSql = expiresAt.toISOString().slice(0, 19).replace('T', ' ');

    await query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)`,
      [users[0].id, tokenHash, expiresSql]
    );

    // Explicitly report email delivery is not configured while providing local reset token in dev mode
    return res.json({
      message: 'Password reset token generated. Note: External SMTP email service is not configured in local mode; use the verification code below on the Reset Password form.',
      emailConfigured: false,
      localResetToken: rawToken,
      expiresInMinutes: 30
    });
  } catch (err) {
    next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const token = sanitizeString(req.body.token, 128);
    const newPassword = req.body.newPassword || req.body.password;

    if (!token) {
      return res.status(400).json({ error: 'Reset token is required.' });
    }
    if (!isStrongEnoughPassword(newPassword)) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }

    const tokenHash = hashToken(token);
    const rows = await query(
      `SELECT id, user_id FROM password_resets
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()
       ORDER BY id DESC LIMIT 1`,
      [tokenHash]
    );

    if (!rows.length) {
      return res.status(400).json({ error: 'Invalid or expired password reset token.' });
    }

    const passwordHash = await hashPassword(newPassword);
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, rows[0].user_id]);
    await query('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [rows[0].id]);

    return res.json({ message: 'Password has been reset successfully. You may now log in.' });
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const currentPassword = req.body.currentPassword;
    const newPassword = req.body.newPassword;

    if (!currentPassword || !isStrongEnoughPassword(newPassword)) {
      return res.status(400).json({ error: 'Current password and a new password (min 8 chars) are required.' });
    }

    const rows = await query('SELECT password_hash FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    if (!rows.length) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const ok = await verifyPassword(currentPassword, rows[0].password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await hashPassword(newPassword);
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);

    return res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  logout,
  me,
  forgotPassword,
  resetPassword,
  changePassword
};
