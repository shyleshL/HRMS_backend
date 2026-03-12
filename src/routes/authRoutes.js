const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { verifyToken } = require('../middleware/auth');

// Public routes
router.post('/register', authController.register);
router.post('/login', authController.login);

// Force change password (uses temp token from login when must_change_password is true)
router.post('/force-change-password', verifyToken, authController.forceChangePassword);

// Protected routes
router.get('/profile', verifyToken, authController.getProfile);
router.put('/password', verifyToken, authController.updatePassword);
router.post('/logout', verifyToken, authController.logout);

module.exports = router;
