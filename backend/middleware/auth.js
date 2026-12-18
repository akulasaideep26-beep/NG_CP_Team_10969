const jwt = require('jsonwebtoken');
const { query } = require('../config/database');
const { parsePositiveInt } = require('../utils/validators');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_only_fallback_secret_change_in_env';
const COOKIE_NAME = process.env.COOKIE_NAME || 'meditrack_token';

function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      full_name: user.full_name
    },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  return null;
}

async function authenticate(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    }

    const rows = await query(
      'SELECT id, full_name, email, phone_number, role, age, preferred_language, is_active FROM users WHERE id = ? LIMIT 1',
      [decoded.sub]
    );

    if (!rows.length || !rows[0].is_active) {
      return res.status(401).json({ error: 'Account not found or inactive.' });
    }

    req.user = rows[0];
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Resolves the authorized patient_profiles record for the authenticated user.
 * Enforces strict RBAC:
 * - Patients can ONLY access their own patient_profile.
 * - Caregivers can ONLY access patients with an active caregiver_patient_access record
 *   and matching permission flag when requiredPermission is passed.
 */
function requirePatientAccess(requiredPermission = null, requireWrite = false) {
  return async (req, res, next) => {
    try {
      const requestedId = parsePositiveInt(req.query.patientId || req.body?.patientId || req.headers['x-patient-id']);

      if (req.user.role === 'patient') {
        const profiles = await query('SELECT * FROM patient_profiles WHERE user_id = ? LIMIT 1', [req.user.id]);
        if (!profiles.length) {
          return res.status(404).json({ error: 'Patient profile not found.' });
        }
        const ownProfile = profiles[0];
        if (requestedId && requestedId !== ownProfile.id) {
          return res.status(403).json({ error: 'Access denied: You are not authorized to access another patient\'s records.' });
        }
        req.patientProfile = ownProfile;
        req.accessPermissions = {
          can_view_medications: 1,
          can_view_dose_status: 1,
          can_view_meal_checkins: 1,
          can_view_reminders: 1,
          can_manage_schedules: 1,
          isOwner: true
        };
        return next();
      }

      if (req.user.role === 'caregiver') {
        const accessRows = await query(
          `SELECT cpa.*, pp.id AS pp_id, pp.user_id AS patient_user_id, pp.full_name, pp.age, pp.date_of_birth,
                  pp.contact_number, pp.email, pp.preferred_language, pp.emergency_contact_name, pp.emergency_contact_phone,
                  pp.known_health_conditions, pp.allergies, pp.dietary_preferences, pp.mobility_limitations, pp.relevant_health_notes, pp.avatar_url
           FROM caregiver_profiles cp
           INNER JOIN caregiver_patient_access cpa ON cpa.caregiver_profile_id = cp.id
           INNER JOIN patient_profiles pp ON pp.id = cpa.patient_id
           WHERE cp.caregiver_user_id = ? AND cpa.access_status = 'active'`,
          [req.user.id]
        );

        if (!accessRows.length) {
          return res.status(403).json({ error: 'No active patient assignments found for this caregiver account.' });
        }

        let matched = accessRows[0];
        if (requestedId) {
          matched = accessRows.find((r) => r.patient_id === requestedId);
          if (!matched) {
            return res.status(403).json({ error: 'Access denied: You do not have permission to view this patient\'s records.' });
          }
        }

        if (requiredPermission && !matched[requiredPermission]) {
          return res.status(403).json({ error: `Access denied: Missing permission (${requiredPermission}).` });
        }

        if (requireWrite && !matched.can_manage_schedules) {
          return res.status(403).json({ error: 'Read-only caregiver access: Schedule modification permission is not enabled.' });
        }

        req.patientProfile = {
          id: matched.pp_id,
          user_id: matched.patient_user_id,
          full_name: matched.full_name,
          age: matched.age,
          date_of_birth: matched.date_of_birth,
          contact_number: matched.contact_number,
          email: matched.email,
          preferred_language: matched.preferred_language,
          emergency_contact_name: matched.emergency_contact_name,
          emergency_contact_phone: matched.emergency_contact_phone,
          known_health_conditions: matched.known_health_conditions,
          allergies: matched.allergies,
          dietary_preferences: matched.dietary_preferences,
          mobility_limitations: matched.mobility_limitations,
          relevant_health_notes: matched.relevant_health_notes,
          avatar_url: matched.avatar_url || null
        };
        req.accessPermissions = {
          can_view_medications: matched.can_view_medications,
          can_view_dose_status: matched.can_view_dose_status,
          can_view_meal_checkins: matched.can_view_meal_checkins,
          can_view_reminders: matched.can_view_reminders,
          can_manage_schedules: matched.can_manage_schedules,
          isOwner: false
        };
        return next();
      }

      return res.status(403).json({ error: 'Unauthorized role.' });
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  COOKIE_NAME,
  signAuthToken,
  authenticate,
  requirePatientAccess
};
