/**
 * Calendar Routes
 * 
 * Handles company calendar management endpoints
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const calendarController = require('../controllers/calendarController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/calendar
 * @desc    Get all calendar events (with optional filters: year, month, is_holiday, is_active)
 * @access  Private (calendar:read)
 */
router.get('/', requirePermission('calendar', 'read'), calendarController.getAllCalendarEvents);

/**
 * @route   GET /api/calendar/:id
 * @desc    Get calendar event by ID
 * @access  Private (calendar:read)
 */
router.get('/:id', requirePermission('calendar', 'read'), calendarController.getCalendarEventById);

/**
 * @route   POST /api/calendar
 * @desc    Create new calendar event
 * @access  Private (calendar:create)
 */
router.post('/', requirePermission('calendar', 'create'), calendarController.createCalendarEvent);

/**
 * @route   PUT /api/calendar/:id
 * @desc    Update calendar event
 * @access  Private (calendar:update)
 */
router.put('/:id', requirePermission('calendar', 'update'), calendarController.updateCalendarEvent);

/**
 * @route   DELETE /api/calendar/:id
 * @desc    Delete calendar event
 * @access  Private (calendar:delete)
 */
router.delete('/:id', requirePermission('calendar', 'delete'), calendarController.deleteCalendarEvent);

module.exports = router;

