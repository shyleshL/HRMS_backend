/**
 * Department Routes
 * 
 * Handles department management endpoints
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const departmentController = require('../controllers/departmentController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/departments
 * @desc    Get all departments
 * @access  Private (departments:read)
 */
router.get('/', requirePermission('departments', 'read'), departmentController.getAllDepartments);

/**
 * @route   GET /api/departments/teams
 * @desc    Get teams by department name (query: ?name=Engineering)
 * @access  Private (departments:read)
 */
router.get('/teams', requirePermission('departments', 'read'), departmentController.getTeamsByDepartmentName);

/**
 * @route   GET /api/departments/teams/:teamId
 * @desc    Get team details with all members (manager, teamlead, employees)
 * @access  Private (departments:read)
 */
router.get('/teams/:teamId', requirePermission('departments', 'read'), departmentController.getTeamDetails);

/**
 * @route   GET /api/departments/:id
 * @desc    Get department by ID
 * @access  Private (departments:read)
 */
router.get('/:id', requirePermission('departments', 'read'), departmentController.getDepartmentById);

/**
 * @route   POST /api/departments
 * @desc    Create new department
 * @access  Private (departments:create)
 */
router.post('/', requirePermission('departments', 'create'), departmentController.createDepartment);

/**
 * @route   PUT /api/departments/:id
 * @desc    Update department
 * @access  Private (departments:update)
 */
router.put('/:id', requirePermission('departments', 'update'), departmentController.updateDepartment);

/**
 * @route   DELETE /api/departments/:id
 * @desc    Delete department
 * @access  Private (departments:delete)
 */
router.delete('/:id', requirePermission('departments', 'delete'), departmentController.deleteDepartment);

module.exports = router;
