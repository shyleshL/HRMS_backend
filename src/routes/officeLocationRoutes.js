/**
 * Office Location Routes
 * 
 * Handles office location configuration endpoints
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const officeLocationController = require('../controllers/officeLocationController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/office-location/active
 * @desc    Get active office location configuration
 * @access  Private (attendance:read)
 */
router.get('/active', requirePermission('attendance', 'read'), officeLocationController.getActiveOfficeLocation);

/**
 * @route   GET /api/office-location
 * @desc    Get all office location configurations
 * @access  Private (attendance:manage)
 */
router.get('/', requirePermission('attendance', 'manage'), officeLocationController.getAllOfficeLocations);

/**
 * @route   GET /api/office-location/:id
 * @desc    Get office location by ID
 * @access  Private (attendance:manage)
 */
router.get('/:id', requirePermission('attendance', 'manage'), officeLocationController.getOfficeLocationById);

/**
 * @route   POST /api/office-location
 * @desc    Create office location configuration
 * @access  Private (attendance:manage)
 */
router.post('/', requirePermission('attendance', 'manage'), officeLocationController.createOfficeLocation);

/**
 * @route   PUT /api/office-location/:id
 * @desc    Update office location configuration
 * @access  Private (attendance:manage)
 */
router.put('/:id', requirePermission('attendance', 'manage'), officeLocationController.updateOfficeLocation);

/**
 * @route   DELETE /api/office-location/:id
 * @desc    Delete office location configuration
 * @access  Private (attendance:manage)
 */
router.delete('/:id', requirePermission('attendance', 'manage'), officeLocationController.deleteOfficeLocation);

module.exports = router;
