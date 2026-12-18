const fs = require('fs');
const { query } = require('../config/database');
const { validateMagicBytes } = require('../middleware/upload');
const { validateAndAnalyzeMedicinePackaging } = require('../services/ocrService');
const { sanitizeString } = require('../utils/validators');

function cleanup(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
}

async function scanMedicinePackage(req, res, next) {
  const file = req.files?.image?.[0] || req.files?.document?.[0] || req.file;
  try {
    if (!file) {
      return res.status(400).json({ error: 'Please capture or upload a medicine packaging photo.' });
    }

    const validBytes = validateMagicBytes(file.path, file.mimetype);
    if (!validBytes) {
      cleanup(file.path);
      return res.status(400).json({ error: 'File content does not match a valid JPG, PNG, or WEBP image.' });
    }

    const analysis = await validateAndAnalyzeMedicinePackaging(file.path, file.mimetype);
    if (!analysis.isValid) {
      cleanup(file.path);
      return res.status(422).json({ error: analysis.error, rejected: true });
    }

    const imageUrl = `/uploads/medicines/${file.filename}`;

    const presRes = await query(
      `INSERT INTO prescriptions (
         patient_id, uploaded_by_user_id, source_type, file_name, stored_file_path,
         mime_type, file_size_bytes, ocr_raw_text, verification_status
       ) VALUES (?, ?, 'medicine_scan', ?, ?, ?, ?, ?, 'pending_verification')`,
      [
        req.patientProfile.id,
        req.user.id,
        sanitizeString(file.originalname, 255),
        `medicines/${file.filename}`,
        file.mimetype,
        file.size,
        analysis.ocrRawText || null
      ]
    );

    if (analysis.medicineInfoId) {
      await query(
        'UPDATE medicine_information SET image_url = COALESCE(image_url, ?) WHERE id = ?',
        [imageUrl, analysis.medicineInfoId]
      );
    }

    return res.status(201).json({
      message: 'Medicine packaging scanned. Please verify extracted details before saving.',
      prescriptionId: presRes.insertId,
      imageUrl,
      ocrConfidence: analysis.ocrConfidence,
      ocrRawText: analysis.ocrRawText,
      medicineInfoId: analysis.medicineInfoId,
      extracted: analysis.extracted,
      possibleMatches: analysis.possibleMatches || [],
      safetyNotice: analysis.safetyNotice
    });
  } catch (err) {
    if (file?.path) cleanup(file.path);
    next(err);
  }
}

module.exports = { scanMedicinePackage };
