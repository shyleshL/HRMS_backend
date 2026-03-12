/**
 * Permission Routes
 * 
 * Handles permission/module management endpoints for RBAC
 * All routes require authentication and permissions:read/manage
 */

const express = require('express');
const router = express.Router();
const permissionController = require('../controllers/permissionController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/permissions/by-module
 * @desc    Get permissions grouped by module
 * @access  Private (permissions:read)
 */
router.get('/by-module', requirePermission('permissions', 'read'), permissionController.getPermissionsByModule);

/**
 * @route   GET /api/permissions
 * @desc    Get all permissions
 * @access  Private (permissions:read)
 */
router.get('/', requirePermission('permissions', 'read'), permissionController.getAllPermissions);

/**
 * @route   POST /api/permissions
 * @desc    Create a new permission
 * @access  Private (permissions:create)
 */
router.post('/', requirePermission('permissions', 'create'), permissionController.createPermission);

/**
 * @route   GET /api/permissions/:id
 * @desc    Get permission by ID
 * @access  Private (permissions:read)
 */
router.get('/:id', requirePermission('permissions', 'read'), permissionController.getPermissionById);

/**
 * @route   PUT /api/permissions/:id
 * @desc    Update permission
 * @access  Private (permissions:update)
 */
router.put('/:id', requirePermission('permissions', 'update'), permissionController.updatePermission);

/**
 * @route   DELETE /api/permissions/:id
 * @desc    Delete permission
 * @access  Private (permissions:delete)
 */
router.delete('/:id', requirePermission('permissions', 'delete'), permissionController.deletePermission);

module.exports = router;

