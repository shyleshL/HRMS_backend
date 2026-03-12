const express = require('express');
const router = express.Router();
const passwordResetController = require('../controllers/passwordResetController');

// Request password reset (public)
router.post('/request', passwordResetController.requestPasswordReset);

// Verify reset token (public)
router.get('/verify/:token', passwordResetController.verifyResetToken);

// Reset password with token (public)
router.post('/reset', passwordResetController.resetPassword);

module.exports = router;
