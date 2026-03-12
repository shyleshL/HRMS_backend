/**
 * Engagement Routes
 * 
 * Handles employee engagement endpoints (surveys, feedback)
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const { verifyToken, requirePermission } = require('../middleware/auth');
const {
    createSurvey,
    getActiveSurveys,
    submitSurveyResponse,
    submitFeedback,
    getEngagementStats,
    getAllFeedback
} = require('../controllers/engagementController');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   POST /api/engagement/surveys
 * @desc    Create a new survey
 * @access  Private (surveys:create)
 */
router.post('/surveys', requirePermission('surveys', 'create'), createSurvey);

/**
 * @route   GET /api/engagement/stats
 * @desc    Get engagement statistics
 * @access  Private (surveys:manage)
 */
router.get('/stats', requirePermission('surveys', 'manage'), getEngagementStats);

/**
 * @route   GET /api/engagement/feedback/all
 * @desc    Get all feedback
 * @access  Private (feedback:manage)
 */
router.get('/feedback/all', requirePermission('feedback', 'manage'), getAllFeedback);

/**
 * @route   GET /api/engagement/surveys/active
 * @desc    Get active surveys
 * @access  Private (surveys:read)
 */
router.get('/surveys/active', requirePermission('surveys', 'read'), getActiveSurveys);

/**
 * @route   POST /api/engagement/surveys/respond
 * @desc    Submit survey response
 * @access  Private (surveys:read) - Any authenticated user can respond
 */
router.post('/surveys/respond', requirePermission('surveys', 'read'), submitSurveyResponse);

/**
 * @route   POST /api/engagement/feedback
 * @desc    Submit feedback
 * @access  Private (feedback:create)
 */
router.post('/feedback', requirePermission('feedback', 'create'), submitFeedback);

module.exports = router;
