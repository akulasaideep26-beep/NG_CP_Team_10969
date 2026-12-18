const express = require('express');
const { authenticate } = require('../middleware/auth');
const { uploadAvatar } = require('../middleware/upload');
const caregiverController = require('../controllers/caregiverController');

const router = express.Router();

router.get('/', authenticate, caregiverController.listCaregivers);
router.post('/', authenticate, caregiverController.createCaregiver);
router.put('/:id', authenticate, caregiverController.updateCaregiver);
router.delete('/:id', authenticate, caregiverController.deleteCaregiver);
router.post('/:id/avatar', authenticate, uploadAvatar.single('avatar'), caregiverController.uploadCaregiverAvatar);

module.exports = router;
