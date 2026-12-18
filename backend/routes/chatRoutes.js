const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const { uploadVoiceNote } = require('../middleware/upload');
const chatController = require('../controllers/chatController');

const router = express.Router();

router.get('/contacts', authenticate, requirePatientAccess(null, false), chatController.getChatContacts);
router.get('/messages', authenticate, requirePatientAccess(null, false), chatController.listMessages);
router.post('/messages', authenticate, requirePatientAccess(null, false), chatController.postMessage);
router.post(
  '/voice',
  authenticate,
  requirePatientAccess(null, false),
  uploadVoiceNote.single('audio'),
  chatController.postVoiceNote
);

module.exports = router;
