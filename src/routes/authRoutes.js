const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { requireAdminAuth, requireUserAuth } = require('../middleware/authMiddleware');
const { authLimiter } = require('../middleware/rateLimiter');

// Admin Login
router.post('/login', authLimiter, authController.login);

// Verify Active Session
router.get('/me', requireAdminAuth, authController.verifySession);

// Admin / User Logout
router.post('/logout', authController.logout);

// Customer Registration & Login
router.post('/register', authLimiter, authController.register);
router.post('/user-login', authLimiter, authController.userLogin);

// Phone OTP Verification (Phase 1 Security)
router.post('/otp/send', authLimiter, authController.sendOtp);
router.post('/otp/verify', authLimiter, authController.verifyOtp);

// Customer Profile Endpoints (when mounted under /api/user or /api/auth)
router.get('/profile', requireUserAuth, authController.getUserProfile);
router.put('/profile', requireUserAuth, authController.updateUserProfile);

// Customer Address Management Endpoints
router.post('/address', requireUserAuth, authController.addAddress);
router.put('/address/:id', requireUserAuth, authController.updateAddress);
router.delete('/address/:id', requireUserAuth, authController.deleteAddress);
router.put('/address/:id/default', requireUserAuth, authController.setDefaultAddress);

// Password Management
router.put('/change-password', requireUserAuth, authController.changePassword);

module.exports = router;

