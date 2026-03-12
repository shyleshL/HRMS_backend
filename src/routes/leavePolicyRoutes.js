/**
 * Leave Policy Routes
 * 
 * Handles leave policy management endpoints
 * Admin/HR can configure leave policies
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const leavePolicyController = require('../controllers/leavePolicyController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/leave-policies
 * @desc    Get all leave policies
 * @access  Private (leave_policies:read)
 * @note    Employees can only see active policies
 */
router.get('/', requirePermission('leave_policies', 'read'), leavePolicyController.getAllLeavePolicies);

/**
 * @route   GET /api/leave-policies/active
 * @desc    Get active leave policies only
 * @access  Private (leave_policies:read)
 */
router.get('/active', requirePermission('leave_policies', 'read'), leavePolicyController.getActiveLeavePolicies);

/**
 * @route   GET /api/leave-policies/:id
 * @desc    Get leave policy by ID
 * @access  Private (leave_policies:read)
 */
router.get('/:id', requirePermission('leave_policies', 'read'), leavePolicyController.getLeavePolicyById);

/**
 * @route   GET /api/leave-policies/type/:leave_type
 * @desc    Get leave policy by leave_type (e.g., 'CL', 'SL', 'EL')
 * @access  Private (leave_policies:read)
 */
router.get('/type/:leave_type', requirePermission('leave_policies', 'read'), leavePolicyController.getLeavePolicyByType);

/**
 * @route   POST /api/leave-policies
 * @desc    Create new leave policy
 * @access  Private (leave_policies:create) - Admin/HR only
 */
router.post('/', requirePermission('leave_policies', 'create'), leavePolicyController.createLeavePolicy);

/**
 * @route   PUT /api/leave-policies/:id
 * @desc    Update leave policy
 * @access  Private (leave_policies:update) - Admin/HR only
 */
router.put('/:id', requirePermission('leave_policies', 'update'), leavePolicyController.updateLeavePolicy);

/**
 * @route   DELETE /api/leave-policies/:id
 * @desc    Delete/Deactivate leave policy (soft delete)
 * @access  Private (leave_policies:delete) - Admin only
 */
router.delete('/:id', requirePermission('leave_policies', 'delete'), leavePolicyController.deleteLeavePolicy);

module.exports = router;

