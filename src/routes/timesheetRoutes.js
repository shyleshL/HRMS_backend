/**
 * Timesheet Routes
 * 
 * Handles timesheet generation endpoints
 * - Daily timesheet with late detection
 * - Monthly timesheet with overtime totals
 * 
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const timesheetController = require('../controllers/timesheetController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/timesheet/daily
 * @desc    Get daily timesheet data with late detection
 * @access  Private (timesheet:read)
 * @query   date - Optional, format YYYY-MM-DD, defaults to today
 */
router.get('/daily', requirePermission('timesheet', 'read'), timesheetController.getDailyTimesheet);

/**
 * @route   GET /api/timesheet/monthly
 * @desc    Get monthly timesheet summary with overtime totals
 * @access  Private (timesheet:read)
 * @query   month - Optional, 1-12, defaults to current month
 * @query   year - Optional, defaults to current year
 * @query   employeeId - Optional, filter by employee
 */
router.get('/monthly', requirePermission('timesheet', 'read'), timesheetController.getMonthlyTimesheet);

module.exports = router;
