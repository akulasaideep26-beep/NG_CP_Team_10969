const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const reminderController = require('../controllers/reminderController');

const router = express.Router();

router.get('/', authenticate, requirePatientAccess('can_view_reminders', false), reminderController.listReminders);
router.get('/adherence', authenticate, requirePatientAccess('can_view_reminders', false), reminderController.getAdherenceReport);
router.get('/tts', authenticate, reminderController.synthesizeReminderTts);
router.post('/', authenticate, requirePatientAccess('can_view_reminders', true), reminderController.createReminder);
router.put('/:id', authenticate, requirePatientAccess('can_view_reminders', false), reminderController.updateReminder);

module.exports = router;
