const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const { askChatbot } = require('../controllers/chatbotController');

const router = express.Router();

router.post('/ask', authenticate, requirePatientAccess(null, false), askChatbot);

module.exports = router;
