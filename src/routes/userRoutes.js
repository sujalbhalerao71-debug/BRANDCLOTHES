const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { requireUserAuth } = require('../middleware/authMiddleware');

// Profile Endpoints
router.get('/profile', requireUserAuth, authController.getUserProfile);
router.put('/profile', requireUserAuth, authController.updateUserProfile);

// Address Management Endpoints
router.post('/address', requireUserAuth, authController.addAddress);
router.put('/address/:id', requireUserAuth, authController.updateAddress);
router.delete('/address/:id', requireUserAuth, authController.deleteAddress);
router.put('/address/:id/default', requireUserAuth, authController.setDefaultAddress);

// Password Management
router.put('/change-password', requireUserAuth, authController.changePassword);

module.exports = router;
