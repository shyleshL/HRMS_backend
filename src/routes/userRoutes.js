/**
 * User Routes
 * 
 * Handles user management endpoints
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/users
 * @desc    Get all users
 * @access  Private (users:read)
 */
router.get('/', requirePermission('users', 'read'), userController.getAllUsers);

/**
 * @route   GET /api/users/:id
 * @desc    Get user by ID
 * @access  Private (users:read)
 */
router.get('/:id', requirePermission('users', 'read'), userController.getUserById);

/**
 * @route   POST /api/users
 * @desc    Create new user
 * @access  Private (users:create)
 */
router.post('/', requirePermission('users', 'create'), userController.createUser);

/**
 * @route   PUT /api/users/:id
 * @desc    Update user
 * @access  Private (users:update)
 */
router.put('/:id', requirePermission('users', 'update'), userController.updateUser);

/**
 * @route   PUT /api/users/:id/role
 * @desc    Update user role
 * @access  Private (users:manage)
 */
router.put('/:id/role', requirePermission('users', 'manage'), userController.updateUserRole);

/**
 * @route   PUT /api/users/:id/status
 * @desc    Toggle user status
 * @access  Private (users:manage)
 */
router.put('/:id/status', requirePermission('users', 'manage'), userController.toggleUserStatus);

/**
 * @route   DELETE /api/users/:id
 * @desc    Delete user
 * @access  Private (users:delete)
 */
router.delete('/:id', requirePermission('users', 'delete'), userController.deleteUser);

module.exports = router;
