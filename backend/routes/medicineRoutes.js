const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const { uploadMedicinePhoto } = require('../middleware/upload');
const { scanMedicinePackage } = require('../controllers/medicineScanController');

const router = express.Router();

router.post(
  '/scan-package',
  authenticate,
  requirePatientAccess('can_view_medications', true),
  uploadMedicinePhoto.fields([
    { name: 'image', maxCount: 1 },
    { name: 'document', maxCount: 1 }
  ]),
  scanMedicinePackage
);

module.exports = router;
