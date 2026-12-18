const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const multer = require('multer');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const MEDICINE_UPLOAD_DIR = path.join(UPLOAD_DIR, 'medicines');
const REPORT_UPLOAD_DIR = path.join(UPLOAD_DIR, 'reports');
const AVATAR_UPLOAD_DIR = path.join(UPLOAD_DIR, 'avatars');
const VOICE_UPLOAD_DIR = path.join(UPLOAD_DIR, 'voice');

for (const dir of [UPLOAD_DIR, MEDICINE_UPLOAD_DIR, REPORT_UPLOAD_DIR, AVATAR_UPLOAD_DIR, VOICE_UPLOAD_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf'
]);

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

const AVATAR_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.avif', '.heic', '.heif', ''
]);

const ALLOWED_AUDIO_EXTENSIONS = new Set(['.webm', '.ogg', '.mp3', '.wav', '.m4a', '.mp4']);

function createStorage(targetDir, allowedExts = ALLOWED_EXTENSIONS, defaultExt = '.bin') {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, targetDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = allowedExts.has(ext) && ext ? ext : defaultExt;
      const uniqueName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${safeExt}`;
      cb(null, uniqueName);
    }
  });
}

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
    return cb(new Error('Invalid file type. Allowed formats: JPG, PNG, WEBP, PDF.'));
  }
  cb(null, true);
}

function imageOnlyFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) || !['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    return cb(new Error('Invalid image type. Please upload JPG, PNG, or WEBP photos.'));
  }
  cb(null, true);
}

/**
 * Permissive pre-filter for avatar uploads: relies on actual binary magic-byte inspection
 * and image decoding rather than forcing users to match extensions or manually pick a format.
 */
function avatarFilter(_req, file, cb) {
  const mime = String(file.mimetype || '').toLowerCase().split(';')[0];
  const ext = path.extname(file.originalname || '').toLowerCase();
  const isImageMime = mime.startsWith('image/') || mime === 'application/octet-stream' || mime === '';
  if (!isImageMime && !AVATAR_EXTENSIONS.has(ext)) {
    return cb(new Error('Unsupported image format. Please choose a valid image file (JPG, PNG, WEBP, GIF, BMP, TIFF, AVIF, HEIC).'));
  }
  cb(null, true);
}

function voiceFilter(_req, file, cb) {
  const mime = String(file.mimetype || '').toLowerCase().split(';')[0];
  if (mime.startsWith('audio/') || mime === 'video/webm') {
    return cb(null, true);
  }
  return cb(new Error('Invalid voice note format. Expected audio recording (WEBM, OGG, MP3, WAV, M4A).'));
}

const uploadPrescription = multer({
  storage: createStorage(UPLOAD_DIR),
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }
});

const uploadMedicinePhoto = multer({
  storage: createStorage(MEDICINE_UPLOAD_DIR),
  fileFilter: imageOnlyFilter,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }
});

const uploadReport = multer({
  storage: createStorage(REPORT_UPLOAD_DIR),
  fileFilter,
  limits: { fileSize: 15 * 1024 * 1024, files: 1 }
});

const uploadAvatar = multer({
  storage: createStorage(AVATAR_UPLOAD_DIR, AVATAR_EXTENSIONS, '.img'),
  fileFilter: avatarFilter,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }
});

const uploadVoiceNote = multer({
  storage: createStorage(VOICE_UPLOAD_DIR, ALLOWED_AUDIO_EXTENSIONS, '.webm'),
  fileFilter: voiceFilter,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }
});

function detectImageFormatFromFile(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(32);
    const bytesRead = fs.readSync(fd, buf, 0, 32, 0);
    fs.closeSync(fd);
    if (bytesRead < 4) return null;

    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { format: 'jpeg', ext: '.jpg', browserNative: true };
    }
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { format: 'png', ext: '.png', browserNative: true };
    }
    if (bytesRead >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      return { format: 'webp', ext: '.webp', browserNative: true };
    }
    const head6 = buf.toString('ascii', 0, 6);
    if (head6 === 'GIF87a' || head6 === 'GIF89a') {
      return { format: 'gif', ext: '.gif', browserNative: true };
    }
    if (buf[0] === 0x42 && buf[1] === 0x4d) {
      return { format: 'bmp', ext: '.bmp', browserNative: false };
    }
    if (
      (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
      (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
    ) {
      return { format: 'tiff', ext: '.tiff', browserNative: false };
    }
    if (bytesRead >= 12 && buf.toString('ascii', 4, 8) === 'ftyp') {
      const brandSlice = buf.toString('ascii', 8, bytesRead).toLowerCase();
      if (brandSlice.includes('avif') || brandSlice.includes('avis')) {
        return { format: 'avif', ext: '.avif', browserNative: true };
      }
      if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heif'].some((b) => brandSlice.includes(b))) {
        return { format: 'heic', ext: '.heic', browserNative: false };
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Verifies real image content (rejecting corrupted/spoofed files), normalizes extension to detected format,
 * and safely converts non-browser-native formats (BMP, TIFF, HEIC when OS codec available) to PNG.
 */
function processAndValidateAvatar(filePath) {
  const detected = detectImageFormatFromFile(filePath);
  if (!detected) {
    throw new Error('Invalid or corrupted file. Supported image formats: JPG, JPEG, PNG, WEBP, GIF, BMP, TIFF, AVIF, HEIC.');
  }

  const baseName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}`;
  const dir = path.dirname(filePath);

  if (detected.format === 'heic') {
    throw new Error('HEIC/HEIF server decoder is not installed on this host. Please upload JPG, PNG, WEBP, GIF, BMP, TIFF, or AVIF.');
  }

  const pyScript = `
import sys
from PIL import Image
src, dst, convert_png = sys.argv[1], sys.argv[2], sys.argv[3] == '1'
with Image.open(src) as im:
    im.load()
    if convert_png:
        out = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
        out.save(dst, format='PNG', optimize=True)
print('OK')
`;

  if (!detected.browserNative) {
    const outPath = path.join(dir, `${baseName}.png`);
    execFileSync('python', ['-c', pyScript, filePath, outPath, '1'], { timeout: 10000, stdio: 'pipe' });
    try { fs.unlinkSync(filePath); } catch { /* ignore */ }
    return { finalPath: outPath, filename: path.basename(outPath), detectedFormat: detected.format, convertedTo: 'png' };
  }

  // Verify browser-native image isn't corrupted/truncated using Pillow (falls back gracefully if python missing)
  try {
    execFileSync('python', ['-c', pyScript, filePath, filePath, '0'], { timeout: 8000, stdio: 'pipe' });
  } catch (err) {
    if (err.status !== undefined && err.status !== 0) {
      throw new Error('The selected image file appears corrupted or unreadable.');
    }
  }

  const normalizedPath = path.join(dir, `${baseName}${detected.ext}`);
  if (normalizedPath !== filePath) {
    fs.renameSync(filePath, normalizedPath);
  }
  return {
    finalPath: normalizedPath,
    filename: path.basename(normalizedPath),
    detectedFormat: detected.format,
    convertedTo: detected.format
  };
}

function validateMagicBytes(filePath, mimeType) {
  try {
    const cleanMime = String(mimeType || '').toLowerCase().split(';')[0];
    if (cleanMime === 'application/pdf') {
      const fd = fs.openSync(filePath, 'r');
      const buf = Buffer.alloc(4);
      fs.readSync(fd, buf, 0, 4, 0);
      fs.closeSync(fd);
      return buf.toString('ascii', 0, 4) === '%PDF';
    }
    const detected = detectImageFormatFromFile(filePath);
    if (!detected) return false;
    if (cleanMime === 'image/jpeg') return detected.format === 'jpeg';
    if (cleanMime === 'image/png') return detected.format === 'png';
    if (cleanMime === 'image/webp') return detected.format === 'webp';
    return Boolean(detected);
  } catch {
    return false;
  }
}

module.exports = {
  UPLOAD_DIR,
  MEDICINE_UPLOAD_DIR,
  REPORT_UPLOAD_DIR,
  AVATAR_UPLOAD_DIR,
  VOICE_UPLOAD_DIR,
  uploadPrescription,
  uploadMedicinePhoto,
  uploadReport,
  uploadAvatar,
  uploadVoiceNote,
  detectImageFormatFromFile,
  processAndValidateAvatar,
  validateMagicBytes
};
