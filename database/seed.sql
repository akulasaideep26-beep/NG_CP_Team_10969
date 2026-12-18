-- MediTrack Care – Demonstration Sample Data
-- Note: All accounts and medical examples below are clearly identified demonstration records.
-- Demo password for all seeded accounts: Demo@1234

USE meditrack_care;

SET NAMES utf8mb4;

-- Valid bcrypt hash (10 rounds) for 'Demo@1234'
-- Verified and updated if needed by backend/utils/initDb.js
INSERT INTO users (id, full_name, email, phone_number, password_hash, role, age, preferred_language) VALUES
(1, 'Lakshmi Narayana', 'lakshmi.patient@meditrack.demo', '+91 98480 11223', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'patient', 68, 'en'),
(2, 'Ananya Sharma', 'ananya.caregiver@meditrack.demo', '+91 98480 44556', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'caregiver', 36, 'en'),
(3, 'Ramesh Kulkarni', 'ramesh.patient@meditrack.demo', '+91 98480 77889', '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'patient', 72, 'hi')
ON DUPLICATE KEY UPDATE full_name = VALUES(full_name);

-- Patient Profiles
INSERT INTO patient_profiles (
  id, user_id, full_name, age, date_of_birth, contact_number, email, preferred_language,
  emergency_contact_name, emergency_contact_phone, known_health_conditions, allergies,
  dietary_preferences, mobility_limitations, relevant_health_notes
) VALUES
(
  1, 1, 'Lakshmi Narayana', 68, '1958-05-14', '+91 98480 11223', 'lakshmi.patient@meditrack.demo', 'en',
  'Ananya Sharma (Daughter)', '+91 98480 44556',
  'Type 2 Diabetes, Mild Hypertension, Hypothyroidism',
  'Penicillin (rash)',
  'Vegetarian, low-salt South Indian home meals',
  'Mild knee stiffness; prefers low-impact indoor walking or seated exercises',
  'Prefers taking morning thyroid tablet at least 30-45 minutes before breakfast.'
),
(
  2, 3, 'Ramesh Kulkarni', 72, '1954-09-22', '+91 98480 77889', 'ramesh.patient@meditrack.demo', 'hi',
  'Meera Kulkarni (Spouse)', '+91 98480 99001',
  'Dyslipidemia, Mild Gastric Reflux',
  'None reported',
  'Vegetarian, soft warm meals',
  'Uses walking cane outdoors; seated mobility recommended indoors',
  'Avoids late heavy dinners due to gastric discomfort.'
)
ON DUPLICATE KEY UPDATE full_name = VALUES(full_name);

-- User Preferences
INSERT INTO user_preferences (user_id, theme, language, view_mode, sound_alerts_enabled, sound_tone, push_notifications_enabled) VALUES
(1, 'soft-lavender', 'en', 'desktop', 1, 'gentle_chime', 1),
(2, 'modern-clinical', 'en', 'desktop', 1, 'soft_bell', 1),
(3, 'mint-healthcare', 'hi', 'desktop', 1, 'gentle_chime', 1)
ON DUPLICATE KEY UPDATE theme = VALUES(theme);

-- Caregiver Profiles & Patient Authorization
INSERT INTO caregiver_profiles (id, owner_user_id, caregiver_user_id, caregiver_name, contact_number, email, relationship, caregiver_role_type, follow_up_notes) VALUES
(1, 1, 2, 'Ananya Sharma', '+91 98480 44556', 'ananya.caregiver@meditrack.demo', 'Daughter', 'family', 'Checks evening blood pressure and confirms dinner medication.'),
(2, 1, NULL, 'Dr. Karthik Rao (Family Physician)', '+91 98490 33221', 'karthik.clinic@meditrack.demo', 'Consulting Physician', 'doctor', 'Monthly prescription review every first Saturday.')
ON DUPLICATE KEY UPDATE caregiver_name = VALUES(caregiver_name), caregiver_role_type = VALUES(caregiver_role_type);

INSERT INTO caregiver_patient_access (
  id, caregiver_profile_id, patient_id,
  can_view_medications, can_view_dose_status, can_view_meal_checkins, can_view_reminders, can_manage_schedules, access_status
) VALUES
(1, 1, 1, 1, 1, 1, 1, 0, 'active')
ON DUPLICATE KEY UPDATE access_status = VALUES(access_status);

-- Verified Medicine Information Reference Catalog
INSERT INTO medicine_information (
  id, medicine_name, generic_name, brand_examples, standard_strengths, medicine_category,
  general_uses, common_side_effects, important_precautions, food_interactions, storage_instructions,
  trusted_source, source_url, is_verified
) VALUES
(
  1, 'Metformin', 'Metformin Hydrochloride', 'Glycomet, Glucophage', '500 mg, 850 mg, 1000 mg', 'Biguanide Antidiabetic',
  'Educational reference: Commonly prescribed to help manage blood sugar levels in adults with Type 2 diabetes alongside diet and physical activity.',
  'Mild nausea, stomach upset, loose stools, or metallic taste (often improves when taken with meals).',
  'Inform your doctor before procedures using iodinated contrast dye or if you experience severe vomiting, dehydration, or kidney problems.',
  'Generally taken with or immediately after meals to reduce stomach discomfort. Limit excessive alcohol intake.',
  'Store in a cool, dry place below 25°C away from direct sunlight and moisture.',
  'MedlinePlus / NLM Drug Information', 'https://medlineplus.gov/druginfo/meds/a696005.html', 1
),
(
  2, 'Amlodipine', 'Amlodipine Besylate', 'Amlong, Norvasc, Stamlo', '2.5 mg, 5 mg, 10 mg', 'Calcium Channel Blocker (Antihypertensive)',
  'Educational reference: Used to help lower high blood pressure and manage certain types of chest discomfort (angina).',
  'Mild ankle swelling, flushing, dizziness when standing up quickly, or fatigue.',
  'Rise slowly from sitting or lying positions to reduce dizziness. Do not stop taking blood pressure medication abruptly without medical guidance.',
  'May be taken with or without food. Moderate grapefruit intake should be discussed with a clinician if large quantities are consumed.',
  'Keep tightly closed at room temperature (15°C–30°C), protected from light and humidity.',
  'MedlinePlus / NLM Drug Information', 'https://medlineplus.gov/druginfo/meds/a692044.html', 1
),
(
  3, 'Levothyroxine', 'Levothyroxine Sodium', 'Thyronorm, Eltroxin, Synthroid', '25 mcg, 50 mcg, 75 mcg, 100 mcg', 'Thyroid Hormone Replacement',
  'Educational reference: Prescribed to replace or supplement thyroid hormone when the thyroid gland does not produce enough.',
  'When properly dosed, side effects are uncommon; excessive dosing may cause palpitations, tremor, sweating, or restlessness.',
  'Consistency in timing and brand matters. Report chest pain, rapid heartbeat, or unusual fatigue to your physician.',
  'Usually taken on an empty stomach with plain water 30–60 minutes before breakfast. Separate by 4 hours from calcium, iron supplements, or high-soy meals.',
  'Store in original light-resistant container at room temperature away from bathroom moisture.',
  'MedlinePlus / NLM Drug Information', 'https://medlineplus.gov/druginfo/meds/a682461.html', 1
),
(
  4, 'Pantoprazole', 'Pantoprazole Sodium', 'Pan 40, Pantocid, Protonix', '20 mg, 40 mg', 'Proton Pump Inhibitor (PPI)',
  'Educational reference: Reduces stomach acid production for conditions such as acid reflux (GERD) or stomach irritation.',
  'Mild headache, abdominal gas, or occasional nausea.',
  'Long-term continuous use should be periodically reviewed by a physician, especially regarding vitamin B12 or magnesium levels.',
  'Typically taken 30–60 minutes before the first meal of the day when prescribed once daily.',
  'Store at room temperature below 25°C in a dry place.',
  'MedlinePlus / NLM Drug Information', 'https://medlineplus.gov/druginfo/meds/a601246.html', 1
),
(
  5, 'Atorvastatin', 'Atorvastatin Calcium', 'Atorva, Lipitor, Tonact', '10 mg, 20 mg, 40 mg', 'HMG-CoA Reductase Inhibitor (Statin)',
  'Educational reference: Used to lower LDL cholesterol and triglycerides and support cardiovascular risk reduction.',
  'Mild muscle aches, digestive upset, or slight headache.',
  'Promptly report unexplained muscle pain, tenderness, or dark urine to your doctor.',
  'Can be taken with or without food at the same time daily. Avoid large amounts of grapefruit juice.',
  'Store in a dry place at 20°C–25°C.',
  'MedlinePlus / NLM Drug Information', 'https://medlineplus.gov/druginfo/meds/a600045.html', 1
),
(
  6, 'Paracetamol', 'Acetaminophen', 'Dolo 650, Crocin, Tylenol', '500 mg, 650 mg', 'Analgesic / Antipyretic',
  'Educational reference: Commonly used for mild-to-moderate aches and fever relief.',
  'Generally well tolerated at recommended doses; rare allergic skin reactions.',
  'Do not exceed maximum daily total across all medicines containing paracetamol/acetaminophen. Consult a doctor if liver disease is present.',
  'May be taken with or without food. Avoid alcohol while taking regularly.',
  'Store below 30°C in a dry place out of reach of children.',
  'MedlinePlus / NLM Drug Information', 'https://medlineplus.gov/druginfo/meds/a681004.html', 1
),
(
  7, 'Vitamin D3', 'Cholecalciferol', 'Uprise-D3, Calcirol', '1000 IU, 2000 IU, 60000 IU', 'Vitamin Supplement',
  'Educational reference: Supports bone health, calcium absorption, and correction of Vitamin D deficiency.',
  'Usually well tolerated; excessive intake over time can raise blood calcium.',
  'Do not take high-dose weekly capsules daily. Follow exact prescribed frequency.',
  'Best absorbed when taken with a meal containing healthy fats.',
  'Store in a cool, dry place away from heat and light.',
  'NIH Office of Dietary Supplements', 'https://ods.od.nih.gov/factsheets/VitaminD-Consumer/', 1
)
ON DUPLICATE KEY UPDATE trusted_source = VALUES(trusted_source);

-- Sample Prescription Record (for Lakshmi Narayana)
INSERT INTO prescriptions (
  id, patient_id, uploaded_by_user_id, source_type, doctor_name, prescription_date, verification_status, notes
) VALUES
(
  1, 1, 1, 'manual', 'Dr. Karthik Rao', DATE_SUB(CURDATE(), INTERVAL 14 DAY), 'verified',
  'Demo active prescription for Type 2 Diabetes, BP, and Hypothyroidism.'
),
(
  2, 2, 3, 'manual', 'Dr. S. Deshmukh', DATE_SUB(CURDATE(), INTERVAL 10 DAY), 'verified',
  'Demo prescription for Ramesh Kulkarni.'
)
ON DUPLICATE KEY UPDATE verification_status = VALUES(verification_status);

INSERT INTO prescription_medicines (
  id, prescription_id, patient_id, medicine_info_id, medicine_name, brand, strength, dosage, frequency,
  morning_timing, afternoon_timing, night_timing, food_instruction, duration_days, start_date, end_date,
  doctor_instructions, user_verified
) VALUES
(1, 1, 1, 3, 'Levothyroxine', 'Thyronorm', '50 mcg', '1 tablet', 'Once Daily', '06:30:00', NULL, NULL, 'Before Food', 90, DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_ADD(CURDATE(), INTERVAL 76 DAY), 'Take on empty stomach with plain water 45 mins before breakfast.', 1),
(2, 1, 1, 1, 'Metformin', 'Glycomet', '500 mg', '1 tablet', 'Twice Daily', '08:30:00', NULL, '20:30:00', 'After Food', 90, DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_ADD(CURDATE(), INTERVAL 76 DAY), 'Take after breakfast and after dinner with water.', 1),
(3, 1, 1, 2, 'Amlodipine', 'Amlong', '5 mg', '1 tablet', 'Once Daily', '09:00:00', NULL, NULL, 'After Food', 90, DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_ADD(CURDATE(), INTERVAL 76 DAY), 'Take every morning at the same time.', 1),
(4, 1, 1, 7, 'Vitamin D3', 'Uprise-D3', '1000 IU', '1 capsule', 'Once Daily', NULL, '13:30:00', NULL, 'With Food', 60, DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_ADD(CURDATE(), INTERVAL 46 DAY), 'Take during lunch for better absorption.', 1),
(5, 2, 2, 4, 'Pantoprazole', 'Pan 40', '40 mg', '1 tablet', 'Once Daily', '07:00:00', NULL, NULL, 'Before Food', 30, DATE_SUB(CURDATE(), INTERVAL 10 DAY), DATE_ADD(CURDATE(), INTERVAL 20 DAY), 'Take 30 minutes before breakfast.', 1),
(6, 2, 2, 5, 'Atorvastatin', 'Atorva', '10 mg', '1 tablet', 'Once Daily', NULL, NULL, '21:30:00', 'After Food', 60, DATE_SUB(CURDATE(), INTERVAL 10 DAY), DATE_ADD(CURDATE(), INTERVAL 50 DAY), 'Take after dinner.', 1)
ON DUPLICATE KEY UPDATE dosage = VALUES(dosage);

-- Medication Schedules
INSERT INTO medication_schedules (
  id, patient_id, prescription_medicine_id, medicine_info_id, medicine_name, brand, strength, dosage, frequency,
  morning_timing, afternoon_timing, night_timing, food_instruction, duration_days, start_date, end_date,
  doctor_instructions, is_active
) VALUES
(1, 1, 1, 3, 'Levothyroxine', 'Thyronorm', '50 mcg', '1 tablet', 'Once Daily', '06:30:00', NULL, NULL, 'Before Food', 90, DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_ADD(CURDATE(), INTERVAL 76 DAY), 'Take on empty stomach with plain water 45 mins before breakfast.', 1),
(2, 1, 2, 1, 'Metformin', 'Glycomet', '500 mg', '1 tablet', 'Twice Daily', '08:30:00', NULL, '20:30:00', 'After Food', 90, DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_ADD(CURDATE(), INTERVAL 76 DAY), 'Take after breakfast and after dinner with water.', 1),
(3, 1, 3, 2, 'Amlodipine', 'Amlong', '5 mg', '1 tablet', 'Once Daily', '09:00:00', NULL, NULL, 'After Food', 90, DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_ADD(CURDATE(), INTERVAL 76 DAY), 'Take every morning at the same time.', 1),
(4, 1, 4, 7, 'Vitamin D3', 'Uprise-D3', '1000 IU', '1 capsule', 'Once Daily', NULL, '13:30:00', NULL, 'With Food', 60, DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_ADD(CURDATE(), INTERVAL 46 DAY), 'Take during lunch for better absorption.', 1),
(5, 2, 5, 4, 'Pantoprazole', 'Pan 40', '40 mg', '1 tablet', 'Once Daily', '07:00:00', NULL, NULL, 'Before Food', 30, DATE_SUB(CURDATE(), INTERVAL 10 DAY), DATE_ADD(CURDATE(), INTERVAL 20 DAY), 'Take 30 minutes before breakfast.', 1),
(6, 2, 6, 5, 'Atorvastatin', 'Atorva', '10 mg', '1 tablet', 'Once Daily', NULL, NULL, '21:30:00', 'After Food', 60, DATE_SUB(CURDATE(), INTERVAL 10 DAY), DATE_ADD(CURDATE(), INTERVAL 50 DAY), 'Take after dinner.', 1)
ON DUPLICATE KEY UPDATE is_active = VALUES(is_active);

-- Today's Medication Logs (for Lakshmi Narayana: 5 total doses today -> 2 Taken, 2 Pending, 1 Skipped)
INSERT INTO medication_logs (patient_id, schedule_id, log_date, dose_slot, scheduled_time, status, taken_at, logged_by_user_id) VALUES
(1, 1, CURDATE(), 'morning', '06:30:00', 'Taken', CONCAT(CURDATE(), ' 06:35:00'), 1),
(1, 2, CURDATE(), 'morning', '08:30:00', 'Taken', CONCAT(CURDATE(), ' 08:40:00'), 1),
(1, 3, CURDATE(), 'morning', '09:00:00', 'Skipped', NULL, 1),
(1, 4, CURDATE(), 'afternoon', '13:30:00', 'Pending', NULL, NULL),
(1, 2, CURDATE(), 'night', '20:30:00', 'Pending', NULL, NULL),
(2, 5, CURDATE(), 'morning', '07:00:00', 'Taken', CONCAT(CURDATE(), ' 07:05:00'), 3),
(2, 6, CURDATE(), 'night', '21:30:00', 'Pending', NULL, NULL)
ON DUPLICATE KEY UPDATE status = VALUES(status);

-- Meal Check-ins (Today + Past 6 Days for 7-day history)
INSERT INTO meal_checkins (patient_id, checkin_date, meal_type, status, responded_at, updated_by_user_id) VALUES
(1, CURDATE(), 'breakfast', 'Yes', CONCAT(CURDATE(), ' 08:15:00'), 1),
(1, CURDATE(), 'lunch', 'Pending', NULL, NULL),
(1, CURDATE(), 'snacks', 'Pending', NULL, NULL),
(1, CURDATE(), 'dinner', 'Pending', NULL, NULL),
(1, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'breakfast', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'lunch', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'snacks', 'No', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'dinner', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'breakfast', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'lunch', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'snacks', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'dinner', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'breakfast', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'lunch', 'Pending', NULL, NULL),
(1, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'snacks', 'No', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'dinner', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 4 DAY), 'breakfast', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 4 DAY), 'lunch', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 4 DAY), 'snacks', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 4 DAY), 'dinner', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'breakfast', 'No', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'lunch', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'snacks', 'Pending', NULL, NULL),
(1, DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'dinner', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 6 DAY), 'breakfast', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 6 DAY), 'lunch', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 6 DAY), 'snacks', 'Yes', NOW(), 1),
(1, DATE_SUB(CURDATE(), INTERVAL 6 DAY), 'dinner', 'Yes', NOW(), 1)
ON DUPLICATE KEY UPDATE status = VALUES(status);

-- Water Intake
INSERT INTO water_intake (patient_id, intake_date, glasses_count) VALUES
(1, CURDATE(), 4),
(1, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 6),
(2, CURDATE(), 3)
ON DUPLICATE KEY UPDATE glasses_count = VALUES(glasses_count);

-- Reminders
INSERT INTO reminders (patient_id, schedule_id, title, medicine_name, dosage, reminder_date, reminder_time, meal_context, status, sound_enabled) VALUES
(1, 1, 'Morning Thyroid Dose', 'Levothyroxine 50 mcg', '1 tablet', CURDATE(), '06:30:00', 'none', 'Taken', 1),
(1, 2, 'Morning Diabetes Dose', 'Metformin 500 mg', '1 tablet', CURDATE(), '08:30:00', 'breakfast', 'Taken', 1),
(1, 3, 'Morning Blood Pressure Dose', 'Amlodipine 5 mg', '1 tablet', CURDATE(), '09:00:00', 'breakfast', 'Skipped', 1),
(1, 4, 'Afternoon Vitamin Dose', 'Vitamin D3 1000 IU', '1 capsule', CURDATE(), '13:30:00', 'lunch', 'Scheduled', 1),
(1, 2, 'Night Diabetes Dose', 'Metformin 500 mg', '1 tablet', CURDATE(), '20:30:00', 'dinner', 'Scheduled', 1),
(2, 5, 'Morning Acidity Dose', 'Pantoprazole 40 mg', '1 tablet', CURDATE(), '07:00:00', 'none', 'Taken', 1),
(2, 6, 'Night Cholesterol Dose', 'Atorvastatin 10 mg', '1 tablet', CURDATE(), '21:30:00', 'dinner', 'Scheduled', 1);

-- Notification History
INSERT INTO notifications (user_id, patient_id, notification_type, title, body, medicine_name, dosage, scheduled_time, delivery_channel, delivery_status, action_taken, is_read) VALUES
(1, 1, 'medication', 'Morning Medication Reminder', 'Time for Levothyroxine 50 mcg (1 tablet) before breakfast.', 'Levothyroxine 50 mcg', '1 tablet', '06:30', 'in_app', 'actioned', 'taken', 1),
(1, 1, 'medication', 'Breakfast Dose & Meal Check-In', 'Take Metformin 500 mg (1 tablet) after breakfast.', 'Metformin 500 mg', '1 tablet', '08:30', 'in_app', 'actioned', 'taken', 1),
(1, 1, 'medication', 'Upcoming Afternoon Reminder', 'Vitamin D3 1000 IU (1 capsule) scheduled with lunch at 13:30.', 'Vitamin D3 1000 IU', '1 capsule', '13:30', 'in_app', 'sent', NULL, 0);

-- Curated Medically Reviewed Food Suggestions
INSERT INTO food_suggestions (
  id, food_name, why_suggested, general_benefits, relevant_precautions,
  suitable_conditions, contraindicated_allergens, medicine_interaction_tags, dietary_tags,
  requires_clinician_review_for, trusted_source
) VALUES
(
  1, 'Plain Curd (Low-Fat Yogurt)',
  'Supports gentle digestion alongside blood-sugar and blood-pressure friendly meals.',
  'Provides gut-friendly probiotics, calcium, and protein with minimal added sugar.',
  'Avoid sweetened flavored yogurts; ensure dairy tolerance. Separate by 4 hours from morning levothyroxine if taking calcium-rich dairy.',
  'diabetes,hypertension,gastric,cholesterol,general', 'dairy,milk,lactose', 'levothyroxine,metformin', 'vegetarian,soft,low-sodium',
  'Severe lactose intolerance or renal potassium/phosphorus restriction', 'NIN India Dietary Guidelines / ICMR'
),
(
  2, 'Buttermilk (Chaas, Unsalted)',
  'Hydrating, light afternoon beverage helpful for gastric comfort and hydration.',
  'Aids hydration and mild digestion without heavy fat or added sugars.',
  'Prepare without excess added table salt for individuals managing blood pressure.',
  'hypertension,gastric,diabetes,general', 'dairy,milk,lactose', 'antihypertensive', 'vegetarian,low-sodium,hydrating',
  'Fluid-restricted heart or kidney conditions', 'ICMR-NIN My Plate for the Day'
),
(
  3, 'Sprouted Moong (Steamed / Lightly Sautéed)',
  'Plant-based protein and soluble fiber option suitable for diabetes and heart health.',
  'Slow-release carbohydrates and fiber help avoid sharp post-meal blood sugar spikes.',
  'Lightly steam sprouts for elderly digestion rather than eating large raw quantities.',
  'diabetes,cholesterol,hypertension,general', 'legumes,moong', 'metformin,statin', 'vegetarian,high-fiber,low-gi',
  'Active gout flare or severe bloating/IBS', 'ICMR-NIN Dietary Guidelines for Indians'
),
(
  4, 'Whole Wheat Roti (Phulka without excess ghee)',
  'Everyday balanced complex carbohydrate staple in modest portions.',
  'Provides steady energy and dietary fiber compared to refined flour.',
  'Keep portion size moderate when managing blood sugar; pair with vegetables and dal.',
  'diabetes,cholesterol,hypertension,thyroid,general', 'gluten,wheat', 'metformin', 'vegetarian,whole-grain',
  'Celiac disease or gluten sensitivity', 'ICMR-NIN Diabetes Meal Planning Guide'
),
(
  5, 'Ragi Porridge (Finger Millet)',
  'Warm, soft, calcium-rich meal easy to chew and gentle for elderly adults.',
  'Low glycemic index grain supporting satiety, bone health, and gentle digestion.',
  'Do not consume right alongside levothyroxine; keep morning thyroid medicine separated by at least 30–60 minutes (and 4 hours from high-calcium meals if advised).',
  'diabetes,hypertension,cholesterol,general', 'millet', 'levothyroxine,metformin', 'vegetarian,soft,low-gi',
  'Advanced kidney stone history (oxalate sensitivity)', 'ICMR-NIN Millet Nutrition Guide'
),
(
  6, 'Roasted Chana (Unsalted)',
  'Convenient high-fiber evening snack alternative to fried or sugary snacks.',
  'Provides plant protein and fiber that help curb mid-evening hunger.',
  'Chew thoroughly and drink water; choose unsalted preparation for blood pressure control.',
  'diabetes,cholesterol,hypertension,general', 'chickpea,legumes', 'metformin,statin', 'vegetarian,low-sodium,low-gi',
  'Swallowing difficulty (dysphagia) or dental chewing difficulty', 'NIN India Healthy Snacking Reference'
),
(
  7, 'Steamed Bottle Gourd (Lauki) & Moong Dal',
  'Mild, low-acid home meal gentle on the stomach and cardiovascular system.',
  'Easy to digest, low in saturated fat, and naturally low in sodium.',
  'Always taste bottle gourd first and discard if bitter.',
  'gastric,hypertension,cholesterol,thyroid,diabetes,general', 'legumes', 'ppi,antihypertensive,statin', 'vegetarian,soft,low-sodium',
  'None typical when fresh and non-bitter', 'ICMR-NIN Senior Nutrition Advisory'
),
(
  8, 'Oats Vegetable Khichdi',
  'Warm one-pot soluble-fiber meal supportive for cholesterol and gentle digestion.',
  'Beta-glucan soluble fiber supports healthy LDL cholesterol levels and regular digestion.',
  'Prepare with minimal oil and moderate spices for gastric comfort.',
  'cholesterol,diabetes,gastric,hypertension,general', 'oats', 'statin,ppi,metformin', 'vegetarian,soft,low-sodium,high-fiber',
  'Severe gluten cross-sensitivity if non-certified oats', 'American Heart Association / NIN Reference'
)
ON DUPLICATE KEY UPDATE trusted_source = VALUES(trusted_source);

-- Curated Medically Reviewed Exercise Suggestions
INSERT INTO exercise_suggestions (
  id, exercise_name, general_benefits, simple_explanation, safety_precautions,
  suitable_conditions, mobility_compatibility, requires_clinician_review_for, trusted_source
) VALUES
(
  1, 'Gentle Indoor Walking',
  'Supports blood sugar regulation, circulation, joint lubrication, and mood.',
  'Walk slowly on a flat, clutter-free indoor corridor or living room for 10–15 minutes at a comfortable conversational pace.',
  'Wear non-slip footwear, keep a sturdy support nearby if balance feels unsteady, and stop immediately if dizzy or short of breath.',
  'diabetes,hypertension,cholesterol,thyroid,general', 'moderate_mobility',
  'Recent falls, unstable angina, severe neuropathy, or acute dizziness', 'WHO Physical Activity Guidelines for Older Adults'
),
(
  2, 'Seated Ankle Pumps & Circles',
  'Encourages lower-leg blood circulation and helps ease stiffness after sitting.',
  'Sit upright in a sturdy chair with feet flat. Slowly lift toes up, press down gently, and rotate ankles in small circles 8–10 times.',
  'Move slowly without forcing stiff joints; stop if sharp calf pain or swelling occurs.',
  'diabetes,hypertension,cholesterol,gastric,thyroid,general', 'seated_only',
  'Sudden one-sided leg swelling or suspected DVT', 'NHS Chair-Based Exercises for Older Adults'
),
(
  3, 'Gentle Seated Neck & Shoulder Stretching',
  'Helps relieve upper-body stiffness and supports comfortable posture.',
  'While seated comfortably, slowly roll shoulders backward in small circles and gently tilt the head side to side without straining.',
  'Never jerk or force the neck; keep movements slow and pain-free.',
  'thyroid,gastric,hypertension,cholesterol,general', 'low_mobility',
  'Cervical spine injury or vertigo triggered by head movement', 'NIA (NIH) Exercise & Physical Activity for Older Adults'
),
(
  4, 'Calm Diaphragmatic Breathing',
  'Promotes relaxation, supports blood pressure calmness, and eases tension.',
  'Sit comfortably with one hand on your belly. Breathe in gently through the nose for 4 seconds, pause briefly, and exhale slowly through the mouth.',
  'Breathe naturally without holding your breath too long or forcing deep inhales if lightheaded.',
  'hypertension,gastric,diabetes,cholesterol,thyroid,general', 'all',
  'Severe COPD flare or acute respiratory distress', 'American Heart Association Relaxation & Breathing Guidance'
),
(
  5, 'Post-Meal Gentle Stroll (10 Minutes)',
  'Helps light digestion and supports gentler post-meal blood sugar curves.',
  'Wait 10–15 minutes after lunch or dinner, then take an unhurried 10-minute indoor stroll.',
  'Keep pace very light; avoid brisk exertion immediately after a full meal or if experiencing reflux.',
  'diabetes,gastric,cholesterol,general', 'moderate_mobility',
  'Post-meal dizziness (postprandial hypotension) or severe reflux', 'American Diabetes Association Movement Guidance'
)
ON DUPLICATE KEY UPDATE trusted_source = VALUES(trusted_source);

-- Initial Private Family & Doctor Chat Messages (for Lakshmi Narayana)
INSERT INTO family_chat_messages (id, patient_id, sender_user_id, sender_role, sender_name, recipient_scope, message_type, content) VALUES
(1, 1, 2, 'family', 'Ananya Sharma', 'family_group', 'text', 'Good morning Amma! Remember to take your morning tablet before breakfast.'),
(2, 1, 1, 'patient', 'Lakshmi Narayana', 'family_group', 'sticker', '💊 Took my medicines')
ON DUPLICATE KEY UPDATE content = VALUES(content);
