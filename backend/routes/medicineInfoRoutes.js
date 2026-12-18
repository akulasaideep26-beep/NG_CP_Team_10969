const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const medicineInfoController = require('../controllers/medicineInfoController');

const router = express.Router();

router.get('/', authenticate, requirePatientAccess('can_view_medications', false), medicineInfoController.getAllMedicineInfo);
router.get('/:id', authenticate, requirePatientAccess('can_view_medications', false), medicineInfoController.getSingleMedicineInfo);

module.exports = router;
