const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const suggestionController = require('../controllers/suggestionController');

const router = express.Router();

router.get('/food', authenticate, requirePatientAccess(null, false), suggestionController.fetchFoodSuggestions);
router.get('/exercise', authenticate, requirePatientAccess(null, false), suggestionController.fetchExerciseSuggestions);

module.exports = router;
