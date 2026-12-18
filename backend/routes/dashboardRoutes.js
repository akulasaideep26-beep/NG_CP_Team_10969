const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const { getDashboard } = require('../controllers/dashboardController');

const router = express.Router();
router.get('/', authenticate, requirePatientAccess(null, false), getDashboard);

module.exports = router;
