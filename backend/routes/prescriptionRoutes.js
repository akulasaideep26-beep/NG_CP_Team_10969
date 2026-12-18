const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const { uploadPrescription } = require('../middleware/upload');
const prescriptionController = require('../controllers/prescriptionController');

const router = express.Router();

router.post(
  '/scan',
  authenticate,
  requirePatientAccess('can_view_medications', true),
  uploadPrescription.single('document'),
  prescriptionController.uploadAndScanPrescription
);
router.post(
  '/upload',
  authenticate,
  requirePatientAccess('can_view_medications', true),
  uploadPrescription.single('document'),
  prescriptionController.uploadAndScanPrescription
);
router.post(
  '/:id/rescan',
  authenticate,
  requirePatientAccess('can_view_medications', true),
  prescriptionController.rescanPrescription
);
router.post(
  '/:id/confirm',
  authenticate,
  requirePatientAccess('can_view_medications', true),
  prescriptionController.confirmPrescriptionMedicines
);
router.get('/', authenticate, requirePatientAccess('can_view_medications', false), prescriptionController.listPrescriptions);
router.get('/:id', authenticate, requirePatientAccess('can_view_medications', false), prescriptionController.getPrescriptionById);
router.get('/:id/file', authenticate, requirePatientAccess('can_view_medications', false), prescriptionController.getPrescriptionFile);

module.exports = router;
