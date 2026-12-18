const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const { uploadReport } = require('../middleware/upload');
const reportController = require('../controllers/reportController');

const router = express.Router();

router.get('/', authenticate, requirePatientAccess('can_view_medications', false), reportController.listReports);
router.post(
  '/extract',
  authenticate,
  requirePatientAccess('can_view_medications', true),
  uploadReport.single('document'),
  reportController.extractCheckupReport
);
router.post('/discard-temp', authenticate, requirePatientAccess('can_view_medications', true), reportController.discardTempReport);
router.post(
  '/',
  authenticate,
  requirePatientAccess('can_view_medications', true),
  (req, res, next) => {
    const ct = req.headers['content-type'] || '';
    if (ct.includes('multipart/form-data')) {
      return uploadReport.single('document')(req, res, next);
    }
    return next();
  },
  reportController.uploadCheckupReport
);
router.get('/:id/file', authenticate, requirePatientAccess('can_view_medications', false), reportController.getReportFile);
router.delete('/:id', authenticate, requirePatientAccess('can_view_medications', true), reportController.deleteReport);

module.exports = router;
