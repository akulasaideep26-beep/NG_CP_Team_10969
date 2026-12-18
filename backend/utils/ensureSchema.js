const { query } = require('../config/database');

let schemaReadyPromise = null;

async function columnExists(tableName, columnName) {
  const dbName = process.env.DB_NAME || 'meditrack_care';
  const rows = await query(
    `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [dbName, tableName, columnName]
  );
  return rows.length > 0;
}

async function getColumnType(tableName, columnName) {
  const dbName = process.env.DB_NAME || 'meditrack_care';
  const rows = await query(
    `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [dbName, tableName, columnName]
  );
  return rows.length ? rows[0].COLUMN_TYPE : '';
}

async function runEnsureSchema() {
  const migrations = [
    { table: 'users', col: 'avatar_url', sql: 'ALTER TABLE users ADD COLUMN avatar_url VARCHAR(500) NULL AFTER preferred_language' },
    { table: 'patient_profiles', col: 'avatar_url', sql: 'ALTER TABLE patient_profiles ADD COLUMN avatar_url VARCHAR(500) NULL AFTER relevant_health_notes' },
    { table: 'caregiver_profiles', col: 'caregiver_role_type', sql: "ALTER TABLE caregiver_profiles ADD COLUMN caregiver_role_type ENUM('family', 'doctor', 'caregiver') NOT NULL DEFAULT 'family' AFTER relationship" },
    { table: 'caregiver_profiles', col: 'avatar_url', sql: 'ALTER TABLE caregiver_profiles ADD COLUMN avatar_url VARCHAR(500) NULL AFTER caregiver_role_type' },
    { table: 'medicine_information', col: 'image_url', sql: 'ALTER TABLE medicine_information ADD COLUMN image_url VARCHAR(500) NULL AFTER source_url' },
    { table: 'prescription_medicines', col: 'image_url', sql: 'ALTER TABLE prescription_medicines ADD COLUMN image_url VARCHAR(500) NULL AFTER doctor_instructions' },
    { table: 'medication_schedules', col: 'image_url', sql: 'ALTER TABLE medication_schedules ADD COLUMN image_url VARCHAR(500) NULL AFTER doctor_instructions' },
    { table: 'medication_logs', col: 'skipped_at', sql: 'ALTER TABLE medication_logs ADD COLUMN skipped_at DATETIME NULL AFTER taken_at' },
    { table: 'reminders', col: 'snooze_until', sql: 'ALTER TABLE reminders ADD COLUMN snooze_until DATETIME NULL AFTER snoozed_until' },
    { table: 'reminders', col: 'skipped_at', sql: 'ALTER TABLE reminders ADD COLUMN skipped_at DATETIME NULL AFTER snooze_until' },
    { table: 'user_preferences', col: 'alarm_volume', sql: 'ALTER TABLE user_preferences ADD COLUMN alarm_volume TINYINT UNSIGNED NOT NULL DEFAULT 80 AFTER sound_tone' },
    { table: 'user_preferences', col: 'meal_times', sql: 'ALTER TABLE user_preferences ADD COLUMN meal_times JSON NULL AFTER alarm_volume' },
    { table: 'user_preferences', col: 'voice_over_enabled', sql: 'ALTER TABLE user_preferences ADD COLUMN voice_over_enabled TINYINT(1) NOT NULL DEFAULT 1 AFTER meal_times' }
  ];

  for (const m of migrations) {
    if (!(await columnExists(m.table, m.col))) {
      await query(m.sql);
    }
  }

  for (const tbl of ['prescription_medicines', 'medication_schedules']) {
    const colType = await getColumnType(tbl, 'food_instruction');
    if (colType && !colType.includes('Empty Stomach')) {
      await query(
        `ALTER TABLE ${tbl} MODIFY COLUMN food_instruction ENUM('Before Food', 'After Food', 'With Food', 'Empty Stomach', 'Anytime') NOT NULL DEFAULT 'After Food'`
      );
    }
  }

  await query(`
    CREATE TABLE IF NOT EXISTS medical_checkup_reports (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      patient_id INT UNSIGNED NOT NULL,
      uploaded_by_user_id INT UNSIGNED NOT NULL,
      title VARCHAR(180) NOT NULL,
      report_type VARCHAR(80) NOT NULL DEFAULT 'Lab Report',
      report_date DATE NULL,
      doctor_or_lab VARCHAR(150) NULL,
      notes TEXT NULL,
      file_name VARCHAR(255) NOT NULL,
      stored_file_path VARCHAR(500) NOT NULL,
      mime_type VARCHAR(100) NOT NULL,
      file_size_bytes INT UNSIGNED NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_mcr_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
      CONSTRAINT fk_mcr_user FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_mcr_patient_date (patient_id, report_date, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS family_chat_messages (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      patient_id INT UNSIGNED NOT NULL,
      sender_user_id INT UNSIGNED NOT NULL,
      sender_role ENUM('patient', 'family', 'doctor', 'caregiver') NOT NULL DEFAULT 'patient',
      sender_name VARCHAR(150) NOT NULL,
      recipient_scope ENUM('family_group', 'doctor', 'caregiver') NOT NULL DEFAULT 'family_group',
      target_caregiver_id INT UNSIGNED NULL,
      message_type ENUM('text', 'voice', 'sticker', 'report_share') NOT NULL DEFAULT 'text',
      content TEXT NULL,
      voice_audio_url VARCHAR(500) NULL,
      duration_sec SMALLINT UNSIGNED NULL,
      shared_report_id INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_fcm_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
      CONSTRAINT fk_fcm_sender FOREIGN KEY (sender_user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_fcm_target_cg FOREIGN KEY (target_caregiver_id) REFERENCES caregiver_profiles(id) ON DELETE SET NULL,
      CONSTRAINT fk_fcm_report FOREIGN KEY (shared_report_id) REFERENCES medical_checkup_reports(id) ON DELETE SET NULL,
      INDEX idx_fcm_patient_scope (patient_id, recipient_scope, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

function ensureSchema() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = runEnsureSchema().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

module.exports = { ensureSchema };
