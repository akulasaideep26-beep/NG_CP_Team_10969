-- Flyway V1 Baseline Schema (Non-destructive; never drops existing tables)
-- Preserves all 18 tables, columns, keys, constraints, and existing data.

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  phone_number VARCHAR(30) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('patient', 'caregiver', 'pharmacist') NOT NULL DEFAULT 'patient',
  age TINYINT UNSIGNED NULL,
  preferred_language ENUM('en', 'te', 'hi', 'ta', 'kn', 'ml', 'mr', 'bn') NOT NULL DEFAULT 'en',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role (role),
  INDEX idx_users_phone (phone_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_resets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_password_resets_token (token_hash),
  INDEX idx_password_resets_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS patient_profiles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  age TINYINT UNSIGNED NULL,
  date_of_birth DATE NULL,
  contact_number VARCHAR(30) NOT NULL,
  email VARCHAR(190) NOT NULL,
  preferred_language ENUM('en', 'te', 'hi', 'ta', 'kn', 'ml', 'mr', 'bn') NOT NULL DEFAULT 'en',
  emergency_contact_name VARCHAR(150) NULL,
  emergency_contact_phone VARCHAR(30) NULL,
  known_health_conditions TEXT NULL,
  allergies TEXT NULL,
  dietary_preferences VARCHAR(255) NULL,
  mobility_limitations VARCHAR(255) NULL,
  relevant_health_notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_patient_profiles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS caregiver_profiles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_user_id INT UNSIGNED NOT NULL,
  caregiver_user_id INT UNSIGNED NULL,
  caregiver_name VARCHAR(150) NOT NULL,
  contact_number VARCHAR(30) NOT NULL,
  email VARCHAR(190) NOT NULL,
  relationship VARCHAR(80) NOT NULL,
  follow_up_notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_caregiver_owner FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_caregiver_user FOREIGN KEY (caregiver_user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_caregiver_owner (owner_user_id),
  INDEX idx_caregiver_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS caregiver_patient_access (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  caregiver_profile_id INT UNSIGNED NOT NULL,
  patient_id INT UNSIGNED NOT NULL,
  can_view_medications TINYINT(1) NOT NULL DEFAULT 1,
  can_view_dose_status TINYINT(1) NOT NULL DEFAULT 1,
  can_view_meal_checkins TINYINT(1) NOT NULL DEFAULT 1,
  can_view_reminders TINYINT(1) NOT NULL DEFAULT 1,
  can_manage_schedules TINYINT(1) NOT NULL DEFAULT 0,
  access_status ENUM('active', 'paused', 'revoked') NOT NULL DEFAULT 'active',
  granted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  can_view_activity TINYINT(1) NOT NULL DEFAULT 1,
  receive_missed_dose_alerts TINYINT(1) NOT NULL DEFAULT 1,
  patient_consent_given TINYINT(1) NOT NULL DEFAULT 1,
  consent_updated_at DATETIME NULL,
  CONSTRAINT fk_cpa_caregiver FOREIGN KEY (caregiver_profile_id) REFERENCES caregiver_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_cpa_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_caregiver_patient (caregiver_profile_id, patient_id),
  INDEX idx_cpa_patient (patient_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS medicine_information (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  medicine_name VARCHAR(150) NOT NULL,
  generic_name VARCHAR(150) NOT NULL,
  brand_examples VARCHAR(255) NULL,
  standard_strengths VARCHAR(150) NULL,
  medicine_category VARCHAR(120) NOT NULL,
  general_uses TEXT NOT NULL,
  common_side_effects TEXT NOT NULL,
  important_precautions TEXT NOT NULL,
  food_interactions TEXT NOT NULL,
  storage_instructions TEXT NOT NULL,
  trusted_source VARCHAR(255) NOT NULL,
  source_url VARCHAR(500) NULL,
  image_url VARCHAR(500) NULL,
  is_verified TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  last_reviewed_at DATE NULL,
  UNIQUE KEY uniq_medicine_generic (medicine_name, generic_name),
  INDEX idx_medinfo_name (medicine_name),
  INDEX idx_medinfo_generic (generic_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS prescriptions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id INT UNSIGNED NOT NULL,
  uploaded_by_user_id INT UNSIGNED NOT NULL,
  source_type ENUM('prescription_scan', 'medicine_scan', 'manual') NOT NULL DEFAULT 'prescription_scan',
  file_name VARCHAR(255) NULL,
  stored_file_path VARCHAR(500) NULL,
  mime_type VARCHAR(100) NULL,
  file_size_bytes INT UNSIGNED NULL,
  ocr_raw_text TEXT NULL,
  doctor_name VARCHAR(150) NULL,
  prescription_date DATE NULL,
  verification_status ENUM('pending_verification', 'verified', 'uncertain_flagged') NOT NULL DEFAULT 'pending_verification',
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  review_status ENUM('pending_review', 'patient_verified', 'pharmacist_approved', 'needs_correction') NOT NULL DEFAULT 'pending_review',
  reviewed_by_user_id INT UNSIGNED NULL,
  reviewed_by_name VARCHAR(150) NULL,
  reviewed_at DATETIME NULL,
  review_notes TEXT NULL,
  CONSTRAINT fk_prescriptions_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_prescriptions_uploader FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_prescriptions_patient (patient_id),
  INDEX idx_prescriptions_status (verification_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS prescription_medicines (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prescription_id INT UNSIGNED NOT NULL,
  patient_id INT UNSIGNED NOT NULL,
  medicine_info_id INT UNSIGNED NULL,
  medicine_name VARCHAR(150) NOT NULL,
  brand VARCHAR(150) NULL,
  strength VARCHAR(80) NULL,
  dosage VARCHAR(100) NOT NULL,
  frequency VARCHAR(100) NOT NULL,
  morning_timing TIME NULL,
  afternoon_timing TIME NULL,
  night_timing TIME NULL,
  food_instruction ENUM('Before Food', 'After Food', 'With Food', 'Empty Stomach', 'Anytime') NOT NULL DEFAULT 'After Food',
  duration_days INT UNSIGNED NULL,
  start_date DATE NOT NULL,
  end_date DATE NULL,
  doctor_instructions TEXT NULL,
  image_url VARCHAR(500) NULL,
  uncertain_fields VARCHAR(255) NULL,
  user_verified TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_pm_prescription FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
  CONSTRAINT fk_pm_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_pm_medinfo FOREIGN KEY (medicine_info_id) REFERENCES medicine_information(id) ON DELETE SET NULL,
  INDEX idx_pm_patient (patient_id),
  INDEX idx_pm_name (medicine_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS medication_schedules (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id INT UNSIGNED NOT NULL,
  prescription_medicine_id INT UNSIGNED NULL,
  medicine_info_id INT UNSIGNED NULL,
  medicine_name VARCHAR(150) NOT NULL,
  brand VARCHAR(150) NULL,
  strength VARCHAR(80) NULL,
  dosage VARCHAR(100) NOT NULL,
  frequency VARCHAR(100) NOT NULL,
  recurrence_type ENUM('once', 'daily', 'multiple_daily', 'custom') NOT NULL DEFAULT 'daily',
  custom_days VARCHAR(64) NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  morning_timing TIME NULL,
  afternoon_timing TIME NULL,
  night_timing TIME NULL,
  food_instruction ENUM('Before Food', 'After Food', 'With Food', 'Empty Stomach', 'Anytime') NOT NULL DEFAULT 'After Food',
  duration_days INT UNSIGNED NULL,
  start_date DATE NOT NULL,
  end_date DATE NULL,
  doctor_instructions TEXT NULL,
  image_url VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  verification_status ENUM('unverified', 'patient_verified', 'pharmacist_approved') NOT NULL DEFAULT 'patient_verified',
  approved_by_user_id INT UNSIGNED NULL,
  approved_by_name VARCHAR(150) NULL,
  approved_at DATETIME NULL,
  pharmacist_notes TEXT NULL,
  CONSTRAINT fk_ms_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_ms_pm FOREIGN KEY (prescription_medicine_id) REFERENCES prescription_medicines(id) ON DELETE SET NULL,
  CONSTRAINT fk_ms_medinfo FOREIGN KEY (medicine_info_id) REFERENCES medicine_information(id) ON DELETE SET NULL,
  INDEX idx_ms_patient_active (patient_id, is_active),
  INDEX idx_ms_dates (start_date, end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS medication_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id INT UNSIGNED NOT NULL,
  schedule_id INT UNSIGNED NOT NULL,
  log_date DATE NOT NULL,
  dose_slot ENUM('morning', 'afternoon', 'night', 'custom') NOT NULL,
  scheduled_time TIME NOT NULL,
  status ENUM('Pending', 'Taken', 'Snoozed', 'Skipped', 'Missed') NOT NULL DEFAULT 'Pending',
  snooze_until DATETIME NULL,
  taken_at DATETIME NULL,
  skipped_at DATETIME NULL,
  logged_by_user_id INT UNSIGNED NULL,
  notes VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  issue_reported TINYINT(1) NOT NULL DEFAULT 0,
  issue_note VARCHAR(500) NULL,
  CONSTRAINT fk_ml_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_ml_schedule FOREIGN KEY (schedule_id) REFERENCES medication_schedules(id) ON DELETE CASCADE,
  CONSTRAINT fk_ml_user FOREIGN KEY (logged_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uniq_schedule_dose_slot (schedule_id, log_date, scheduled_time),
  INDEX idx_ml_patient_date (patient_id, log_date),
  INDEX idx_ml_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meal_checkins (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id INT UNSIGNED NOT NULL,
  checkin_date DATE NOT NULL,
  meal_type ENUM('breakfast', 'lunch', 'snacks', 'dinner') NOT NULL,
  status ENUM('Pending', 'Yes', 'No') NOT NULL DEFAULT 'Pending',
  responded_at DATETIME NULL,
  updated_by_user_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_mc_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_mc_user FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uniq_patient_meal_date (patient_id, checkin_date, meal_type),
  INDEX idx_mc_patient_date (patient_id, checkin_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS water_intake (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id INT UNSIGNED NOT NULL,
  intake_date DATE NOT NULL,
  glasses_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_wi_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_patient_water_date (patient_id, intake_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reminders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id INT UNSIGNED NOT NULL,
  schedule_id INT UNSIGNED NULL,
  title VARCHAR(180) NOT NULL,
  medicine_name VARCHAR(150) NULL,
  dosage VARCHAR(100) NULL,
  reminder_date DATE NOT NULL,
  reminder_time TIME NOT NULL,
  meal_context ENUM('none', 'breakfast', 'lunch', 'snacks', 'dinner') NOT NULL DEFAULT 'none',
  status ENUM('Scheduled', 'Taken', 'Snoozed', 'Skipped', 'Missed') NOT NULL DEFAULT 'Scheduled',
  snoozed_until DATETIME NULL,
  snooze_until DATETIME NULL,
  skipped_at DATETIME NULL,
  sound_enabled TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_rem_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rem_schedule FOREIGN KEY (schedule_id) REFERENCES medication_schedules(id) ON DELETE CASCADE,
  INDEX idx_rem_patient_datetime (patient_id, reminder_date, reminder_time),
  INDEX idx_rem_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  patient_id INT UNSIGNED NULL,
  reminder_id INT UNSIGNED NULL,
  notification_type ENUM('medication', 'meal_prompt', 'test', 'system') NOT NULL DEFAULT 'medication',
  title VARCHAR(180) NOT NULL,
  body VARCHAR(500) NOT NULL,
  medicine_name VARCHAR(150) NULL,
  dosage VARCHAR(100) NULL,
  scheduled_time VARCHAR(20) NULL,
  delivery_channel ENUM('in_app', 'web_push', 'browser_notification') NOT NULL DEFAULT 'in_app',
  delivery_status ENUM('sent', 'delivered', 'dismissed', 'actioned', 'failed') NOT NULL DEFAULT 'sent',
  action_taken VARCHAR(50) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notif_patient FOREIGN KEY (patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_notif_reminder FOREIGN KEY (reminder_id) REFERENCES reminders(id) ON DELETE SET NULL,
  INDEX idx_notif_user_created (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  endpoint VARCHAR(500) NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(255) NOT NULL,
  user_agent VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_user_endpoint (user_id, endpoint(255))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_preferences (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL UNIQUE,
  theme ENUM('soft-lavender', 'modern-clinical', 'mint-healthcare', 'dark-premium') NOT NULL DEFAULT 'soft-lavender',
  language ENUM('en', 'te', 'hi', 'ta', 'kn', 'ml', 'mr', 'bn') NOT NULL DEFAULT 'en',
  view_mode ENUM('desktop', 'phone') NOT NULL DEFAULT 'desktop',
  sound_alerts_enabled TINYINT(1) NOT NULL DEFAULT 1,
  sound_tone ENUM('gentle_chime', 'soft_bell', 'calm_pulse') NOT NULL DEFAULT 'gentle_chime',
  alarm_volume TINYINT UNSIGNED NOT NULL DEFAULT 80,
  meal_times JSON NULL,
  push_notifications_enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_up_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS food_suggestions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  food_name VARCHAR(150) NOT NULL,
  why_suggested TEXT NOT NULL,
  general_benefits TEXT NOT NULL,
  relevant_precautions TEXT NOT NULL,
  suitable_conditions VARCHAR(255) NOT NULL,
  contraindicated_allergens VARCHAR(255) NULL,
  medicine_interaction_tags VARCHAR(255) NULL,
  dietary_tags VARCHAR(120) NULL,
  requires_clinician_review_for VARCHAR(255) NULL,
  trusted_source VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_fs_name (food_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS exercise_suggestions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  exercise_name VARCHAR(150) NOT NULL,
  general_benefits TEXT NOT NULL,
  simple_explanation TEXT NOT NULL,
  safety_precautions TEXT NOT NULL,
  suitable_conditions VARCHAR(255) NOT NULL,
  mobility_compatibility ENUM('all', 'low_mobility', 'seated_only', 'moderate_mobility') NOT NULL DEFAULT 'all',
  requires_clinician_review_for VARCHAR(255) NULL,
  trusted_source VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_es_name (exercise_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
