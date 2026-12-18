const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const waterController = require('../controllers/waterController');

const router = express.Router();

router.get('/', authenticate, requirePatientAccess('can_view_meal_checkins', false), waterController.getWaterIntake);
router.post('/', authenticate, requirePatientAccess('can_view_meal_checkins', false), waterController.updateWaterIntake);

module.exports = router;
