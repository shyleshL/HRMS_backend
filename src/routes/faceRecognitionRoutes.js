/**
 * Face Recognition Routes
 * 
 * Handles face recognition endpoints for attendance
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const faceRecognitionController = require('../controllers/faceRecognitionController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   POST /api/face/register
 * @desc    Register employee face
 * @access  Private (attendance:create)
 */
router.post('/register', requirePermission('attendance', 'create'), faceRecognitionController.registerFace);

/**
 * @route   POST /api/face/verify
 * @desc    Verify face for clock-in
 * @access  Private (attendance:create)
 */
router.post('/verify', requirePermission('attendance', 'create'), faceRecognitionController.verifyFace);

module.exports = router;
