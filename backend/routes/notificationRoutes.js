const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const reminderController = require('../controllers/reminderController');

const router = express.Router();

router.post('/subscribe', authenticate, reminderController.subscribePush);
router.post('/test', authenticate, requirePatientAccess('can_view_reminders', false), reminderController.sendTestNotification);

module.exports = router;
