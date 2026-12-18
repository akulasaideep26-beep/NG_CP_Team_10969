const fs = require('fs');
const path = require('path');
const { query } = require('../config/database');
const { REPORT_UPLOAD_DIR, validateMagicBytes } = require('../middleware/upload');
const { extractTextFromImage } = require('../services/ocrService');
const { sanitizeString, parsePositiveInt } = require('../utils/validators');
const { formatDateYYYYMMDD } = require('../utils/dateUtils');

function cleanup(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
}

const KNOWN_TEST_PATTERNS = [
  { re: /\bhba1c\b|glycated\s*h[ae]moglobin/i, title: 'HbA1c Blood Test Report', type: 'Lab Report' },
  { re: /\bcbc\b|complete\s+blood\s+count|h[ae]mogram/i, title: 'Complete Blood Count (CBC)', type: 'Lab Report' },
  { re: /\blipid\s+profile|cholesterol|triglycerides|hdl|ldl/i, title: 'Lipid Profile Report', type: 'Lab Report' },
  { re: /\bthyroid|\btsh\b|\bt3\b|\bt4\b/i, title: 'Thyroid Function Test (TSH)', type: 'Lab Report' },
  { re: /\bfasting\s+blood\s+sugar|\bfbs\b|\bppbs\b|glucose/i, title: 'Blood Glucose Checkup Report', type: 'Lab Report' },
  { re: /\becg\b|electrocardiogram|echocardiogram|echo\b/i, title: 'Cardiac / ECG Evaluation', type: 'Cardiac / ECG' },
  { re: /\bx-?ray|\bmri\b|\bct\s*scan|\bultrasound|\busg\b/i, title: 'Diagnostic Imaging Report', type: 'Imaging / X-Ray / MRI' },
  { re: /discharge\s+summary/i, title: 'Hospital Discharge Summary', type: 'Discharge Summary' },
  { re: /kidney\s+function|\bkft\b|creatinine|\burea\b/i, title: 'Kidney Function Test (KFT)', type: 'Lab Report' },
  { re: /liver\s+function|\blft\b|bilirubin|sgpt|sgot/i, title: 'Liver Function Test (LFT)', type: 'Lab Report' }
];

function parseDateFromReportText(text) {
  const iso = text.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/);
  if (dmy) {
    const dd = Number(dmy[1]);
    const mm = Number(dmy[2]);
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
      return `${dmy[3]}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }
  const monthNames = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  const named = text.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,]+(20\d{2})\b/i);
  if (named) {
    const mm = monthNames[named[2].slice(0, 3).toLowerCase()];
    if (mm) return `${named[3]}-${mm}-${named[1].padStart(2, '0')}`;
  }
  return formatDateYYYYMMDD();
}

function formatTitleFromFilename(filename = '') {
  const base = path.basename(filename, path.extname(filename))
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base || /^\d+$/.test(base)) return 'Medical Checkup Report';
  return base.replace(/\b\w/g, (c) => c.toUpperCase());
}

async function tryGeminiReportExtraction(filePath, mimeType) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || mimeType === 'application/pdf') return null;

  try {
    const imgBase64 = fs.readFileSync(filePath).toString('base64');
    const prompt = `Extract structured metadata from this medical checkup / lab report image. Return ONLY valid JSON:
{"title": string, "reportType": "Lab Report"|"Imaging / X-Ray / MRI"|"Cardiac / ECG"|"Discharge Summary"|"Doctor Checkup Note", "reportDate": "YYYY-MM-DD", "doctorOrLab": string, "keyFindings": string}`;

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: imgBase64 } }
              ]
            }
          ],
          generationConfig: { responseMimeType: 'application/json' }
        })
      }
    );
    if (!resp.ok) return null;
    const json = await resp.json();
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parseCheckupReportText(rawText = '', originalName = '') {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let title = '';
  let reportType = 'Lab Report';

  for (const pat of KNOWN_TEST_PATTERNS) {
    if (pat.re.test(rawText) || pat.re.test(originalName)) {
      title = pat.title;
      reportType = pat.type;
      break;
    }
  }
  if (!title) {
    const titleCandidate = lines.find((l) => l.length >= 4 && l.length <= 75 && !/^\d{1,2}[-/]\d{1,2}/.test(l));
    title = titleCandidate || formatTitleFromFilename(originalName);
  }

  const labLine = lines.find((l) =>
    /\b(hospital|diagnostics|diagnostic|laboratory|lab|clinic|pathology|medical\s+centre|medical\s+center|dr\.)\b/i.test(l)
  );
  const doctorOrLab = labLine ? labLine.slice(0, 140) : '';

  const reportDate = parseDateFromReportText(rawText);

  const findingLines = lines.filter((l) =>
    /(\d+(?:\.\d+)?\s*(?:mg\/dl|g\/dl|%|mmol\/l|iu\/l|miu\/l|u\/l|mmhg|bpm|cells|\/ul|fl|pg))|\b(normal|high|low|borderline|positive|negative|reactive|impression|finding|result|hba1c|glucose|cholesterol|bp)\b/i.test(l)
  );
  const keyFindings = (findingLines.length ? findingLines.slice(0, 5) : lines.slice(0, 3))
    .join(' • ')
    .slice(0, 900);

  return {
    title,
    reportType,
    reportDate,
    doctorOrLab,
    keyFindings: keyFindings || 'Uploaded checkup document — please verify or type summary findings.'
  };
}

async function extractCheckupReport(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a PDF or image checkup report file.' });
    }
    if (!validateMagicBytes(req.file.path, req.file.mimetype)) {
      cleanup(req.file.path);
      return res.status(400).json({ error: 'Invalid file signature. Upload a valid PDF, JPG, PNG, or WEBP report.' });
    }

    const vision = await tryGeminiReportExtraction(req.file.path, req.file.mimetype);
    if (vision) {
      return res.json({
        message: 'Please confirm if the extracted report details below are accurate',
        requiresConfirmation: true,
        tempFileName: req.file.filename,
        originalName: sanitizeString(req.file.originalname, 255) || req.file.filename,
        mimeType: req.file.mimetype,
        fileSizeBytes: req.file.size,
        ocrConfidence: 92,
        ocrNotice: null,
        extracted: {
          title: sanitizeString(vision.title, 180) || formatTitleFromFilename(req.file.originalname),
          reportType: sanitizeString(vision.reportType, 80) || 'Lab Report',
          reportDate: sanitizeString(vision.reportDate, 20) || formatDateYYYYMMDD(),
          doctorOrLab: sanitizeString(vision.doctorOrLab, 150) || '',
          keyFindings: sanitizeString(vision.keyFindings, 1000) || ''
        }
      });
    }

    const ocr = await extractTextFromImage(req.file.path, req.file.mimetype);
    const parsed = parseCheckupReportText(ocr.text, req.file.originalname);

    return res.json({
      message: 'Please confirm if the extracted report details below are accurate',
      requiresConfirmation: true,
      tempFileName: req.file.filename,
      originalName: sanitizeString(req.file.originalname, 255) || req.file.filename,
      mimeType: req.file.mimetype,
      fileSizeBytes: req.file.size,
      ocrConfidence: ocr.confidence,
      ocrNotice: ocr.notice,
      extracted: parsed
    });
  } catch (err) {
    if (req.file?.path) cleanup(req.file.path);
    next(err);
  }
}

async function listReports(req, res, next) {
  try {
    const reports = await query(
      `SELECT id, patient_id, uploaded_by_user_id, title, report_type, report_date,
              doctor_or_lab, notes, file_name, mime_type, file_size_bytes, created_at
       FROM medical_checkup_reports
       WHERE patient_id = ?
       ORDER BY COALESCE(report_date, DATE(created_at)) DESC, created_at DESC`,
      [req.patientProfile.id]
    );
    return res.json({ reports });
  } catch (err) {
    next(err);
  }
}

async function uploadCheckupReport(req, res, next) {
  try {
    let storedFilename = null;
    let originalName = null;
    let mimeType = null;
    let fileSizeBytes = 0;

    if (req.file) {
      if (!validateMagicBytes(req.file.path, req.file.mimetype)) {
        cleanup(req.file.path);
        return res.status(400).json({ error: 'Invalid file signature. Upload a valid PDF, JPG, PNG, or WEBP report.' });
      }
      storedFilename = req.file.filename;
      originalName = sanitizeString(req.file.originalname, 255) || req.file.filename;
      mimeType = req.file.mimetype;
      fileSizeBytes = req.file.size;
    } else if (req.body.tempFileName) {
      const safeTemp = path.basename(String(req.body.tempFileName));
      const tempFullPath = path.join(REPORT_UPLOAD_DIR, safeTemp);
      if (!fs.existsSync(tempFullPath)) {
        return res.status(404).json({ error: 'Temporary uploaded report file expired or was not found. Please upload again.' });
      }
      storedFilename = safeTemp;
      originalName = sanitizeString(req.body.originalName, 255) || safeTemp;
      mimeType = sanitizeString(req.body.mimeType, 100) || 'application/pdf';
      fileSizeBytes = fs.statSync(tempFullPath).size;
    } else {
      return res.status(400).json({ error: 'Please select a PDF or image checkup report file.' });
    }

    const title = sanitizeString(req.body.title, 180) || originalName || 'Checkup Report';
    const reportType = sanitizeString(req.body.reportType || req.body.report_type, 80) || 'Lab Report';
    const reportDate = sanitizeString(req.body.reportDate || req.body.report_date, 20) || formatDateYYYYMMDD();
    const doctorOrLab = sanitizeString(req.body.doctorOrLab || req.body.doctor_or_lab, 150);
    const notes = sanitizeString(req.body.notes ?? req.body.keyFindings, 1000);

    const insertRes = await query(
      `INSERT INTO medical_checkup_reports (
         patient_id, uploaded_by_user_id, title, report_type, report_date, doctor_or_lab, notes,
         file_name, stored_file_path, mime_type, file_size_bytes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.patientProfile.id,
        req.user.id,
        title,
        reportType,
        reportDate,
        doctorOrLab,
        notes,
        originalName,
        storedFilename,
        mimeType,
        fileSizeBytes
      ]
    );

    const rows = await query(
      `SELECT id, patient_id, uploaded_by_user_id, title, report_type, report_date,
              doctor_or_lab, notes, file_name, mime_type, file_size_bytes, created_at
       FROM medical_checkup_reports WHERE id = ? LIMIT 1`,
      [insertRes.insertId]
    );

    return res.status(201).json({
      message: 'Medical checkup report saved securely.',
      report: rows[0]
    });
  } catch (err) {
    if (req.file?.path) cleanup(req.file.path);
    next(err);
  }
}

async function discardTempReport(req, res, next) {
  try {
    const safeTemp = path.basename(String(req.body?.tempFileName || req.params?.fileName || ''));
    if (safeTemp) {
      cleanup(path.join(REPORT_UPLOAD_DIR, safeTemp));
    }
    return res.json({ message: 'Temporary report discarded.' });
  } catch (err) {
    next(err);
  }
}

async function getReportFile(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid report ID.' });

    const rows = await query(
      'SELECT stored_file_path, mime_type, file_name FROM medical_checkup_reports WHERE id = ? AND patient_id = ? LIMIT 1',
      [id, req.patientProfile.id]
    );
    if (!rows.length || !rows[0].stored_file_path) {
      return res.status(404).json({ error: 'Checkup report not found.' });
    }

    const safeFile = path.basename(rows[0].stored_file_path);
    const fullPath = path.join(REPORT_UPLOAD_DIR, safeFile);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Stored report file is missing on disk.' });
    }

    res.setHeader('Content-Type', rows[0].mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${safeFile}"`);
    return res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
}

async function deleteReport(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid report ID.' });

    const rows = await query(
      'SELECT id, stored_file_path FROM medical_checkup_reports WHERE id = ? AND patient_id = ? LIMIT 1',
      [id, req.patientProfile.id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Checkup report not found.' });
    }

    const fullPath = path.join(REPORT_UPLOAD_DIR, path.basename(rows[0].stored_file_path));
    await query('DELETE FROM medical_checkup_reports WHERE id = ? AND patient_id = ?', [id, req.patientProfile.id]);
    cleanup(fullPath);

    return res.json({ message: 'Checkup report deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listReports,
  extractCheckupReport,
  uploadCheckupReport,
  discardTempReport,
  getReportFile,
  deleteReport
};
