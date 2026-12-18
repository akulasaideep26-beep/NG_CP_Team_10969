const fs = require('fs');
const { query } = require('../config/database');
const { processAndValidateAvatar, validateMagicBytes } = require('../middleware/upload');
const { VALID_LANGUAGES, isValidEmail, isValidPhone, sanitizeString } = require('../utils/validators');

async function getProfile(req, res, next) {
  try {
    const p = req.patientProfile;
    const userRows = await query('SELECT avatar_url FROM users WHERE id = ? LIMIT 1', [p.user_id]);
    const avatarUrl = p.avatar_url || userRows[0]?.avatar_url || null;
    return res.json({
      profile: {
        id: p.id,
        fullName: p.full_name,
        age: p.age,
        dateOfBirth: p.date_of_birth,
        contactNumber: p.contact_number,
        email: p.email,
        preferredLanguage: p.preferred_language,
        emergencyContactName: p.emergency_contact_name,
        emergencyContactPhone: p.emergency_contact_phone,
        knownHealthConditions: p.known_health_conditions,
        allergies: p.allergies,
        dietaryPreferences: p.dietary_preferences,
        mobilityLimitations: p.mobility_limitations,
        relevantHealthNotes: p.relevant_health_notes,
        avatarUrl
      },
      canEdit: req.accessPermissions.isOwner
    });
  } catch (err) {
    next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    if (!req.accessPermissions.isOwner) {
      return res.status(403).json({ error: 'Only the patient account owner can edit their personal medical profile.' });
    }

    const p = req.patientProfile;
    const fullName = sanitizeString(req.body.fullName ?? p.full_name, 150);
    const age = req.body.age !== undefined && req.body.age !== '' ? Number(req.body.age) : p.age;
    const dateOfBirth = req.body.dateOfBirth !== undefined ? (req.body.dateOfBirth || null) : p.date_of_birth;
    const contactNumber = sanitizeString(req.body.contactNumber ?? p.contact_number, 30);
    const email = sanitizeString(req.body.email ?? p.email, 190)?.toLowerCase();
    const preferredLanguage = VALID_LANGUAGES.includes(req.body.preferredLanguage)
      ? req.body.preferredLanguage
      : p.preferred_language;

    if (!fullName || !isValidPhone(contactNumber) || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Valid full name, contact number, and email are required.' });
    }
    if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) {
      return res.status(400).json({ error: 'Age must be between 1 and 120.' });
    }

    await query(
      `UPDATE patient_profiles
       SET full_name = ?, age = ?, date_of_birth = ?, contact_number = ?, email = ?, preferred_language = ?,
           emergency_contact_name = ?, emergency_contact_phone = ?, known_health_conditions = ?,
           allergies = ?, dietary_preferences = ?, mobility_limitations = ?, relevant_health_notes = ?
       WHERE id = ?`,
      [
        fullName,
        age,
        dateOfBirth,
        contactNumber,
        email,
        preferredLanguage,
        sanitizeString(req.body.emergencyContactName, 150),
        sanitizeString(req.body.emergencyContactPhone, 30),
        sanitizeString(req.body.knownHealthConditions, 1000),
        sanitizeString(req.body.allergies, 1000),
        sanitizeString(req.body.dietaryPreferences, 255),
        sanitizeString(req.body.mobilityLimitations, 255),
        sanitizeString(req.body.relevantHealthNotes, 2000),
        p.id
      ]
    );

    await query(
      'UPDATE users SET full_name = ?, age = ?, phone_number = ?, preferred_language = ? WHERE id = ?',
      [fullName, age, contactNumber, preferredLanguage, req.user.id]
    );
    await query(
      'UPDATE user_preferences SET language = ? WHERE user_id = ?',
      [preferredLanguage, req.user.id]
    );

    const updated = await query('SELECT * FROM patient_profiles WHERE id = ? LIMIT 1', [p.id]);
    return res.json({
      message: 'Patient profile updated.',
      profile: {
        id: updated[0].id,
        fullName: updated[0].full_name,
        age: updated[0].age,
        dateOfBirth: updated[0].date_of_birth,
        contactNumber: updated[0].contact_number,
        email: updated[0].email,
        preferredLanguage: updated[0].preferred_language,
        emergencyContactName: updated[0].emergency_contact_name,
        emergencyContactPhone: updated[0].emergency_contact_phone,
        knownHealthConditions: updated[0].known_health_conditions,
        allergies: updated[0].allergies,
        dietaryPreferences: updated[0].dietary_preferences,
        mobilityLimitations: updated[0].mobility_limitations,
        relevantHealthNotes: updated[0].relevant_health_notes,
        avatarUrl: updated[0].avatar_url || null
      }
    });
  } catch (err) {
    next(err);
  }
}

async function uploadProfileAvatar(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please choose an image file to upload.' });
    }

    let processed;
    try {
      processed = processAndValidateAvatar(req.file.path);
    } catch (imgErr) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
      return res.status(400).json({ error: imgErr.message || 'Invalid or corrupted image file.' });
    }

    const avatarUrl = `/uploads/avatars/${processed.filename}`;
    await query('UPDATE users SET avatar_url = ? WHERE id = ?', [avatarUrl, req.user.id]);

    if (req.user.role === 'patient') {
      await query('UPDATE patient_profiles SET avatar_url = ? WHERE user_id = ?', [avatarUrl, req.user.id]);
    } else if (req.user.role === 'caregiver') {
      await query('UPDATE caregiver_profiles SET avatar_url = COALESCE(avatar_url, ?) WHERE caregiver_user_id = ?', [
        avatarUrl,
        req.user.id
      ]);
    }

    return res.json({
      message: 'Profile photo updated.',
      avatarUrl,
      detectedFormat: processed.detectedFormat,
      storedFormat: processed.convertedTo
    });
  } catch (err) {
    if (req.file?.path) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
    }
    next(err);
  }
}

module.exports = { getProfile, updateProfile, uploadProfileAvatar };
