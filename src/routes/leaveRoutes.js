/**
 * Leave Routes
 * 
 * Handles leave management endpoints
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const leaveController = require('../controllers/leaveController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/leaves/stats
 * @desc    Get leave statistics
 * @access  Private (leaves:read)
 */
router.get('/stats', requirePermission('leaves', 'read'), leaveController.getLeaveStats);

/**
 * @route   GET /api/leaves/pending
 * @desc    Get pending leave requests (for Manager/HR)
 * @access  Private (leaves:read)
 */
router.get('/pending', requirePermission('leaves', 'read'), leaveController.getPendingLeaves);

/**
 * @route   GET /api/leaves/my-balances
 * @desc    Get employee's own leave balances
 * @access  Private (leaves:read)
 */
router.get('/my-balances', requirePermission('leaves', 'read'), leaveController.getMyLeaveBalances);

/**
 * @route   GET /api/leaves/approvers
 * @desc    Get available approvers (Managers and HR)
 * @access  Private (leaves:read)
 */
router.get('/approvers', requirePermission('leaves', 'read'), leaveController.getAvailableApprovers);

/**
 * @route   GET /api/leaves/available-types
 * @desc    Get available leave types for employee (filtered by gender)
 * @access  Private (leaves:read)
 */
router.get('/available-types', requirePermission('leaves', 'read'), leaveController.getAvailableLeaveTypes);

/**
 * @route   GET /api/leaves/my-manager
 * @desc    Get employee's manager email from teams table
 * @access  Private (leaves:read)
 */
router.get('/my-manager', requirePermission('leaves', 'read'), leaveController.getMyManagerEmail);

/**
 * @route   GET /api/leaves/hr-manager-emails
 * @desc    Get all HR and Manager role users' emails for CC
 * @access  Private (leaves:read)
 */
router.get('/hr-manager-emails', requirePermission('leaves', 'read'), leaveController.getHRAndManagerEmails);

/**
 * @route   GET /api/leaves/my-leaves
 * @desc    Get all leaves for logged-in user (based on user_id)
 * @access  Private (leaves:read)
 */
router.get('/my-leaves', requirePermission('leaves', 'read'), leaveController.getMyLeaves);

/**
 * @route   GET /api/leaves/my-remaining
 * @desc    Get remaining leaves for logged-in user
 * @access  Private (leaves:read)
 */
router.get('/my-remaining', requirePermission('leaves', 'read'), leaveController.getMyRemainingLeaves);

/**
 * @route   GET /api/leaves
 * @desc    Get all leaves
 * @access  Private (leaves:read)
 */
router.get('/', requirePermission('leaves', 'read'), leaveController.getAllLeaves);

/**
 * @route   GET /api/leaves/:id
 * @desc    Get leave by ID
 * @access  Private (leaves:read)
 */
router.get('/:id', requirePermission('leaves', 'read'), leaveController.getLeaveById);

/**
 * @route   POST /api/leaves
 * @desc    Create leave request
 * @access  Private (leaves:create)
 */
router.post('/', requirePermission('leaves', 'create'), leaveController.createLeave);

/**
 * @route   PUT /api/leaves/:id
 * @desc    Update leave (only pending)
 * @access  Private (leaves:update)
 */
router.put('/:id', requirePermission('leaves', 'update'), leaveController.updateLeave);

/**
 * @route   PUT /api/leaves/:id/approve
 * @desc    Approve leave request
 * @access  Private (leaves:manage)
 */
router.put('/:id/approve', requirePermission('leaves', 'manage'), leaveController.approveLeave);

/**
 * @route   PUT /api/leaves/:id/reject
 * @desc    Reject leave request
 * @access  Private (leaves:manage)
 */
router.put('/:id/reject', requirePermission('leaves', 'manage'), leaveController.rejectLeave);

/**
 * @route   DELETE /api/leaves/:id
 * @desc    Delete leave (only pending)
 * @access  Private (leaves:delete)
 */
router.delete('/:id', requirePermission('leaves', 'delete'), leaveController.deleteLeave);

module.exports = router;
