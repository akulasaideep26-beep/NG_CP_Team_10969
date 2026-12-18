const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const { logDoseAction } = require('../controllers/medicationController');

const router = express.Router();

router.post('/', authenticate, requirePatientAccess('can_view_dose_status', false), logDoseAction);
router.put('/:id', authenticate, requirePatientAccess('can_view_dose_status', false), logDoseAction);

module.exports = router;
