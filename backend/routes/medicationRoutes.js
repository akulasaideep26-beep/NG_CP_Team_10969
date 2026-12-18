const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const medicationController = require('../controllers/medicationController');

const router = express.Router();

router.get('/', authenticate, requirePatientAccess('can_view_medications', false), medicationController.listMedications);
router.post('/', authenticate, requirePatientAccess('can_view_medications', true), medicationController.createMedication);
router.put('/:id', authenticate, requirePatientAccess('can_view_medications', true), medicationController.updateMedication);
router.delete('/:id', authenticate, requirePatientAccess('can_view_medications', true), medicationController.deleteMedication);

module.exports = router;
