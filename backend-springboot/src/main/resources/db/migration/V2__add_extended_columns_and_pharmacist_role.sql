-- Flyway V2: Safe idempotent migration verifying extended columns without modifying or dropping existing data
-- Uses INFORMATION_SCHEMA checks so it runs cleanly whether applied after V1 or baselined over an existing Node.js DB.

DROP PROCEDURE IF EXISTS meditrack_ensure_col;
DELIMITER $$
CREATE PROCEDURE meditrack_ensure_col(
    IN p_table VARCHAR(64),
    IN p_col VARCHAR(64),
    IN p_ddl TEXT
)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table AND COLUMN_NAME = p_col
    ) THEN
        SET @sql_stmt = p_ddl;
        PREPARE stmt FROM @sql_stmt;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END$$
DELIMITER ;

CALL meditrack_ensure_col('medicine_information', 'image_url', 'ALTER TABLE medicine_information ADD COLUMN image_url VARCHAR(500) NULL AFTER source_url');
CALL meditrack_ensure_col('medicine_information', 'last_reviewed_at', 'ALTER TABLE medicine_information ADD COLUMN last_reviewed_at DATE NULL AFTER updated_at');
CALL meditrack_ensure_col('prescription_medicines', 'image_url', 'ALTER TABLE prescription_medicines ADD COLUMN image_url VARCHAR(500) NULL AFTER doctor_instructions');
CALL meditrack_ensure_col('medication_schedules', 'image_url', 'ALTER TABLE medication_schedules ADD COLUMN image_url VARCHAR(500) NULL AFTER doctor_instructions');
CALL meditrack_ensure_col('medication_schedules', 'recurrence_type', "ALTER TABLE medication_schedules ADD COLUMN recurrence_type ENUM('once','daily','multiple_daily','custom') NOT NULL DEFAULT 'daily' AFTER frequency");
CALL meditrack_ensure_col('medication_schedules', 'custom_days', 'ALTER TABLE medication_schedules ADD COLUMN custom_days VARCHAR(64) NULL AFTER recurrence_type');
CALL meditrack_ensure_col('medication_schedules', 'timezone', "ALTER TABLE medication_schedules ADD COLUMN timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata' AFTER custom_days");
CALL meditrack_ensure_col('medication_schedules', 'verification_status', "ALTER TABLE medication_schedules ADD COLUMN verification_status ENUM('unverified','patient_verified','pharmacist_approved') NOT NULL DEFAULT 'patient_verified' AFTER updated_at");
CALL meditrack_ensure_col('medication_schedules', 'approved_by_user_id', 'ALTER TABLE medication_schedules ADD COLUMN approved_by_user_id INT UNSIGNED NULL AFTER verification_status');
CALL meditrack_ensure_col('medication_schedules', 'approved_by_name', 'ALTER TABLE medication_schedules ADD COLUMN approved_by_name VARCHAR(150) NULL AFTER approved_by_user_id');
CALL meditrack_ensure_col('medication_schedules', 'approved_at', 'ALTER TABLE medication_schedules ADD COLUMN approved_at DATETIME NULL AFTER approved_by_name');
CALL meditrack_ensure_col('medication_schedules', 'pharmacist_notes', 'ALTER TABLE medication_schedules ADD COLUMN pharmacist_notes TEXT NULL AFTER approved_at');
CALL meditrack_ensure_col('medication_logs', 'skipped_at', 'ALTER TABLE medication_logs ADD COLUMN skipped_at DATETIME NULL AFTER taken_at');
CALL meditrack_ensure_col('medication_logs', 'issue_reported', 'ALTER TABLE medication_logs ADD COLUMN issue_reported TINYINT(1) NOT NULL DEFAULT 0 AFTER updated_at');
CALL meditrack_ensure_col('medication_logs', 'issue_note', 'ALTER TABLE medication_logs ADD COLUMN issue_note VARCHAR(500) NULL AFTER issue_reported');
CALL meditrack_ensure_col('prescriptions', 'review_status', "ALTER TABLE prescriptions ADD COLUMN review_status ENUM('pending_review','patient_verified','pharmacist_approved','needs_correction') NOT NULL DEFAULT 'pending_review' AFTER updated_at");
CALL meditrack_ensure_col('prescriptions', 'reviewed_by_user_id', 'ALTER TABLE prescriptions ADD COLUMN reviewed_by_user_id INT UNSIGNED NULL AFTER review_status');
CALL meditrack_ensure_col('prescriptions', 'reviewed_by_name', 'ALTER TABLE prescriptions ADD COLUMN reviewed_by_name VARCHAR(150) NULL AFTER reviewed_by_user_id');
CALL meditrack_ensure_col('prescriptions', 'reviewed_at', 'ALTER TABLE prescriptions ADD COLUMN reviewed_at DATETIME NULL AFTER reviewed_by_name');
CALL meditrack_ensure_col('prescriptions', 'review_notes', 'ALTER TABLE prescriptions ADD COLUMN review_notes TEXT NULL AFTER reviewed_at');
CALL meditrack_ensure_col('reminders', 'snooze_until', 'ALTER TABLE reminders ADD COLUMN snooze_until DATETIME NULL AFTER snoozed_until');
CALL meditrack_ensure_col('reminders', 'skipped_at', 'ALTER TABLE reminders ADD COLUMN skipped_at DATETIME NULL AFTER snooze_until');
CALL meditrack_ensure_col('user_preferences', 'alarm_volume', 'ALTER TABLE user_preferences ADD COLUMN alarm_volume TINYINT UNSIGNED NOT NULL DEFAULT 80 AFTER sound_tone');
CALL meditrack_ensure_col('user_preferences', 'meal_times', 'ALTER TABLE user_preferences ADD COLUMN meal_times JSON NULL AFTER alarm_volume');
CALL meditrack_ensure_col('caregiver_patient_access', 'can_view_activity', 'ALTER TABLE caregiver_patient_access ADD COLUMN can_view_activity TINYINT(1) NOT NULL DEFAULT 1 AFTER updated_at');
CALL meditrack_ensure_col('caregiver_patient_access', 'receive_missed_dose_alerts', 'ALTER TABLE caregiver_patient_access ADD COLUMN receive_missed_dose_alerts TINYINT(1) NOT NULL DEFAULT 1 AFTER can_view_activity');
CALL meditrack_ensure_col('caregiver_patient_access', 'patient_consent_given', 'ALTER TABLE caregiver_patient_access ADD COLUMN patient_consent_given TINYINT(1) NOT NULL DEFAULT 1 AFTER receive_missed_dose_alerts');
CALL meditrack_ensure_col('caregiver_patient_access', 'consent_updated_at', 'ALTER TABLE caregiver_patient_access ADD COLUMN consent_updated_at DATETIME NULL AFTER patient_consent_given');

DROP PROCEDURE IF EXISTS meditrack_ensure_col;
