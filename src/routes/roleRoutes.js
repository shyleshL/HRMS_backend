/**
 * Role Routes
 * 
 * Handles role management endpoints for RBAC
 * All routes require authentication and admin/manage permissions
 */

const express = require('express');
const router = express.Router();
const roleController = require('../controllers/roleController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/roles/permissions-matrix
 * @desc    Get role-permissions matrix for UI
 * @access  Private (roles:read)
 */
router.get('/permissions-matrix', requirePermission('roles', 'read'), roleController.getPermissionsMatrix);

/**
 * @route   POST /api/roles/assign
 * @desc    Assign role to user
 * @access  Private (roles:manage)
 */
router.post('/assign', requirePermission('roles', 'manage'), roleController.assignRoleToUser);

/**
 * @route   GET /api/roles
 * @desc    Get all roles
 * @access  Private (roles:read)
 */
router.get('/', requirePermission('roles', 'read'), roleController.getAllRoles);

/**
 * @route   POST /api/roles
 * @desc    Create a new role
 * @access  Private (roles:create)
 */
router.post('/', requirePermission('roles', 'create'), roleController.createRole);

/**
 * @route   GET /api/roles/:id
 * @desc    Get role by ID
 * @access  Private (roles:read)
 */
router.get('/:id', requirePermission('roles', 'read'), roleController.getRoleById);

/**
 * @route   PUT /api/roles/:id
 * @desc    Update role
 * @access  Private (roles:update)
 */
router.put('/:id', requirePermission('roles', 'update'), roleController.updateRole);

/**
 * @route   DELETE /api/roles/:id
 * @desc    Delete role
 * @access  Private (roles:delete)
 */
router.delete('/:id', requirePermission('roles', 'delete'), roleController.deleteRole);

/**
 * @route   PUT /api/roles/:id/permissions
 * @desc    Update role permissions
 * @access  Private (roles:manage)
 */
router.put('/:id/permissions', requirePermission('roles', 'manage'), roleController.updateRolePermissions);

module.exports = router;

