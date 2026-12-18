const fs = require('fs');
const path = require('path');
const { query, pool } = require('../config/database');
const { validateMagicBytes, UPLOAD_DIR } = require('../middleware/upload');
const {
  validateAndParsePrescription,
  validateAndAnalyzeMedicinePackaging
} = require('../services/ocrService');
const { rebuildFutureRemindersForSchedule } = require('../services/scheduleService');
const { formatDateYYYYMMDD, addDays, normalizeTime } = require('../utils/dateUtils');
const { VALID_FOOD_INSTRUCTIONS, sanitizeString, parsePositiveInt } = require('../utils/validators');

function removeFileQuietly(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup failure
  }
}

async function uploadAndScanPrescription(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select or capture a prescription or medicine image.' });
    }

    const validBytes = validateMagicBytes(req.file.path, req.file.mimetype);
    if (!validBytes) {
      removeFileQuietly(req.file.path);
      return res.status(400).json({ error: 'File content does not match an allowed image or PDF format.' });
    }

    const sourceType = req.body.sourceType === 'medicine_scan' ? 'medicine_scan' : 'prescription_scan';

    let extractedMedicines = [];
    let medicineScanAnalysis = null;
    let ocrConfidence = 0;
    let ocrRawText = '';
    let ocrNotice = null;
    let doctorName = null;

    if (sourceType === 'medicine_scan') {
      const pkg = await validateAndAnalyzeMedicinePackaging(req.file.path, req.file.mimetype);
      if (!pkg.isValid) {
        removeFileQuietly(req.file.path);
        return res.status(422).json({ error: pkg.error, rejected: true });
      }
      ocrConfidence = pkg.ocrConfidence;
      ocrRawText = pkg.ocrRawText;
      medicineScanAnalysis = pkg;
    } else {
      const scan = await validateAndParsePrescription(req.file.path, req.file.mimetype);
      if (!scan.isValid) {
        removeFileQuietly(req.file.path);
        return res.status(422).json({ error: scan.error, rejected: true });
      }
      ocrConfidence = scan.ocrConfidence;
      ocrRawText = scan.ocrRawText;
      ocrNotice = scan.ocrNotice;
      doctorName = scan.doctorName;
      extractedMedicines = scan.extractedMedicines;
    }

    const result = await query(
      `INSERT INTO prescriptions (
         patient_id, uploaded_by_user_id, source_type, file_name, stored_file_path,
         mime_type, file_size_bytes, ocr_raw_text, doctor_name, verification_status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_verification')`,
      [
        req.patientProfile.id,
        req.user.id,
        sourceType,
        sanitizeString(req.file.originalname, 255),
        req.file.filename,
        req.file.mimetype,
        req.file.size,
        ocrRawText || null,
        doctorName
      ]
    );

    return res.status(201).json({
      message: 'Document validated and scanned. Please verify extracted fields before saving.',
      prescriptionId: result.insertId,
      sourceType,
      doctorName,
      ocrConfidence,
      ocrRawText,
      ocrNotice,
      requiresUserVerification: true,
      extractedMedicines,
      medicineScanAnalysis
    });
  } catch (err) {
    if (req.file?.path) removeFileQuietly(req.file.path);
    next(err);
  }
}

async function rescanPrescription(req, res, next) {
  try {
    const prescriptionId = parsePositiveInt(req.params.id);
    if (!prescriptionId) return res.status(400).json({ error: 'Invalid prescription ID.' });

    const rows = await query(
      'SELECT * FROM prescriptions WHERE id = ? AND patient_id = ? LIMIT 1',
      [prescriptionId, req.patientProfile.id]
    );
    if (!rows.length || !rows[0].stored_file_path) {
      return res.status(404).json({ error: 'Stored prescription image not found.' });
    }

    const p = rows[0];
    const fullPath = path.join(UPLOAD_DIR, path.basename(p.stored_file_path));
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Prescription file is missing on disk.' });
    }

    const scan = await validateAndParsePrescription(fullPath, p.mime_type || 'image/png');
    if (!scan.isValid) {
      return res.status(422).json({ error: scan.error, rejected: true });
    }

    await query(
      'UPDATE prescriptions SET ocr_raw_text = ?, doctor_name = COALESCE(?, doctor_name) WHERE id = ?',
      [scan.ocrRawText || null, scan.doctorName, prescriptionId]
    );

    return res.json({
      message: 'Prescription re-scanned. Please verify extracted details.',
      prescriptionId,
      doctorName: scan.doctorName,
      ocrConfidence: scan.ocrConfidence,
      ocrRawText: scan.ocrRawText,
      ocrNotice: scan.ocrNotice,
      extractedMedicines: scan.extractedMedicines
    });
  } catch (err) {
    next(err);
  }
}

async function confirmPrescriptionMedicines(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const prescriptionId = parsePositiveInt(req.params.id);
    if (!prescriptionId) return res.status(400).json({ error: 'Invalid prescription ID.' });

    const presRows = await query(
      'SELECT * FROM prescriptions WHERE id = ? AND patient_id = ? LIMIT 1',
      [prescriptionId, req.patientProfile.id]
    );
    if (!presRows.length) {
      return res.status(404).json({ error: 'Prescription record not found.' });
    }

    const items = Array.isArray(req.body.medicines) ? req.body.medicines : [];
    if (!items.length) {
      return res.status(400).json({ error: 'Please include at least one verified medicine entry.' });
    }

    const createdSchedules = [];
    await conn.beginTransaction();

    for (const item of items) {
      const medicineName = sanitizeString(item.medicineName || item.medicine_name, 150);
      const brand = sanitizeString(item.brand, 150);
      const strength = sanitizeString(item.strength, 80);
      const dosage = sanitizeString(item.dosage, 100);
      const frequency = sanitizeString(item.frequency, 100) || 'Once Daily';
      const morningTiming = normalizeTime(item.morningTiming || item.morning_timing);
      const afternoonTiming = normalizeTime(item.afternoonTiming || item.afternoon_timing);
      const nightTiming = normalizeTime(item.nightTiming || item.night_timing);
      const foodRaw = item.foodInstruction || item.food_instruction || 'After Food';
      const foodInstruction = VALID_FOOD_INSTRUCTIONS.includes(foodRaw) ? foodRaw : 'After Food';
      const durationDays = parsePositiveInt(item.durationDays || item.duration_days);
      const startDate = item.startDate || item.start_date || formatDateYYYYMMDD();
      let endDate = item.endDate || item.end_date || null;
      if (!endDate && durationDays) endDate = addDays(startDate, durationDays);
      const doctorInstructions = sanitizeString(item.doctorInstructions || item.doctor_instructions, 1000);
      const imageUrl = sanitizeString(item.imageUrl || item.image_url, 500);

      if (!medicineName || !dosage || (!morningTiming && !afternoonTiming && !nightTiming)) {
        await conn.rollback();
        return res.status(400).json({
          error: 'Each verified medicine requires medicine name, dosage, and at least one scheduled time.'
        });
      }

      const [medInfoRows] = await conn.execute(
        `SELECT id FROM medicine_information
         WHERE LOWER(medicine_name) = LOWER(?) OR LOWER(generic_name) = LOWER(?) LIMIT 1`,
        [medicineName, medicineName]
      );
      const medicineInfoId = medInfoRows.length ? medInfoRows[0].id : null;

      const [pmRes] = await conn.execute(
        `INSERT INTO prescription_medicines (
           prescription_id, patient_id, medicine_info_id, medicine_name, brand, strength, dosage, frequency,
           morning_timing, afternoon_timing, night_timing, food_instruction, duration_days,
           start_date, end_date, doctor_instructions, image_url, user_verified
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          prescriptionId, req.patientProfile.id, medicineInfoId, medicineName, brand, strength, dosage, frequency,
          morningTiming, afternoonTiming, nightTiming, foodInstruction, durationDays,
          startDate, endDate, doctorInstructions, imageUrl
        ]
      );

      const [schedRes] = await conn.execute(
        `INSERT INTO medication_schedules (
           patient_id, prescription_medicine_id, medicine_info_id, medicine_name, brand, strength, dosage, frequency,
           morning_timing, afternoon_timing, night_timing, food_instruction, duration_days,
           start_date, end_date, doctor_instructions, image_url, is_active
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          req.patientProfile.id, pmRes.insertId, medicineInfoId, medicineName, brand, strength, dosage, frequency,
          morningTiming, afternoonTiming, nightTiming, foodInstruction, durationDays,
          startDate, endDate, doctorInstructions, imageUrl
        ]
      );

      createdSchedules.push(schedRes.insertId);
    }

    await conn.execute(
      `UPDATE prescriptions SET verification_status = 'verified', doctor_name = COALESCE(?, doctor_name) WHERE id = ?`,
      [sanitizeString(req.body.doctorName, 150), prescriptionId]
    );

    await conn.commit();

    for (const schedId of createdSchedules) {
      const rows = await query('SELECT * FROM medication_schedules WHERE id = ? LIMIT 1', [schedId]);
      if (rows.length) await rebuildFutureRemindersForSchedule(rows[0]);
    }

    return res.status(201).json({
      message: 'Verified prescription medicines saved to medication schedule.',
      scheduleIds: createdSchedules
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

async function listPrescriptions(req, res, next) {
  try {
    const rows = await query(
      `SELECT id, source_type, file_name, mime_type, ocr_raw_text, doctor_name, prescription_date,
              verification_status, notes, created_at
       FROM prescriptions
       WHERE patient_id = ?
       ORDER BY created_at DESC`,
      [req.patientProfile.id]
    );
    return res.json({ prescriptions: rows });
  } catch (err) {
    next(err);
  }
}

async function getPrescriptionById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid prescription ID.' });

    const rows = await query(
      'SELECT * FROM prescriptions WHERE id = ? AND patient_id = ? LIMIT 1',
      [id, req.patientProfile.id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Prescription not found.' });
    }

    const medicines = await query(
      'SELECT * FROM prescription_medicines WHERE prescription_id = ? ORDER BY id ASC',
      [id]
    );

    const p = rows[0];
    return res.json({
      prescription: {
        id: p.id,
        sourceType: p.source_type,
        fileName: p.file_name,
        mimeType: p.mime_type,
        hasFile: Boolean(p.stored_file_path),
        ocrRawText: p.ocr_raw_text,
        doctorName: p.doctor_name,
        prescriptionDate: p.prescription_date,
        verificationStatus: p.verification_status,
        notes: p.notes,
        createdAt: p.created_at
      },
      medicines
    });
  } catch (err) {
    next(err);
  }
}

async function getPrescriptionFile(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid prescription ID.' });

    const rows = await query(
      'SELECT stored_file_path, mime_type, file_name FROM prescriptions WHERE id = ? AND patient_id = ? LIMIT 1',
      [id, req.patientProfile.id]
    );
    if (!rows.length || !rows[0].stored_file_path) {
      return res.status(404).json({ error: 'Prescription document file not found.' });
    }

    const safeFile = path.basename(rows[0].stored_file_path);
    const fullPath = path.join(UPLOAD_DIR, safeFile);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Stored file missing on disk.' });
    }

    res.setHeader('Content-Type', rows[0].mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${safeFile}"`);
    return res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  uploadAndScanPrescription,
  rescanPrescription,
  confirmPrescriptionMedicines,
  listPrescriptions,
  getPrescriptionById,
  getPrescriptionFile
};
