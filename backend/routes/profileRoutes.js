const express = require('express');
const { authenticate, requirePatientAccess } = require('../middleware/auth');
const { uploadAvatar } = require('../middleware/upload');
const profileController = require('../controllers/profileController');

const router = express.Router();

router.get('/', authenticate, requirePatientAccess(null, false), profileController.getProfile);
router.put('/', authenticate, requirePatientAccess(null, false), profileController.updateProfile);
router.post('/avatar', authenticate, uploadAvatar.single('avatar'), profileController.uploadProfileAvatar);

module.exports = router;
