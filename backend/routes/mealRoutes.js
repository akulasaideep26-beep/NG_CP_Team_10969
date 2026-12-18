const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const mealController = require('../controllers/mealController');

const router = express.Router();

router.get('/', authenticate, requirePatientAccess('can_view_meal_checkins', false), mealController.getMeals);
router.post('/checkin', authenticate, requirePatientAccess('can_view_meal_checkins', false), mealController.upsertMealCheckin);
router.put('/checkin/:id', authenticate, requirePatientAccess('can_view_meal_checkins', false), mealController.updateMealCheckinById);

module.exports = router;
