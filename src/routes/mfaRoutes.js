const express = require('express');
const router = express.Router();
const mfaController = require('../controllers/mfaController');
const { verifyToken } = require('../middleware/auth');

// Verify MFA during login (PUBLIC route - no auth required, part of login flow)
router.post('/verify-login', mfaController.verifyMFALogin);

// All other routes require authentication
router.use(verifyToken);

// Setup MFA - Generate secret and QR code
router.post('/setup', mfaController.setupMFA);

// Verify and enable MFA
router.post('/verify', mfaController.verifyAndEnableMFA);

// Disable MFA (requires password confirmation)
router.post('/disable', mfaController.disableMFA);

// Regenerate backup codes (requires password confirmation)
router.post('/backup-codes', mfaController.regenerateBackupCodes);

module.exports = router;
