const express = require('express');
const { authenticate } = require('../middleware/auth');
const settingsController = require('../controllers/settingsController');

const router = express.Router();

router.get('/', authenticate, settingsController.getSettings);
router.put('/', authenticate, settingsController.updateSettings);

module.exports = router;
