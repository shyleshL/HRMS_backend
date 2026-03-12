/**
 * Employee Routes
 * 
 * Handles employee management endpoints including document uploads
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const employeeController = require('../controllers/employeeController');
const employeeDocumentController = require('../controllers/employeeDocumentController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

// ==================== STATISTICS ====================

/**
 * @route   GET /api/employees/stats
 * @desc    Get employee statistics
 * @access  Private (employees:read)
 */
router.get('/stats', requirePermission('employees', 'read'), employeeController.getEmployeeStats);

// ==================== EMPLOYEE CRUD ====================

/**
 * @route   GET /api/employees
 * @desc    Get all employees with pagination
 * @access  Private (employees:read)
 */
router.get('/', requirePermission('employees', 'read'), employeeController.getAllEmployees);

/**
 * @route   POST /api/employees
 * @desc    Create employee profile for an existing user (user_id required)
 * @note    Users should be created first via /api/users endpoint
 * @access  Private (employees:create)
 */
router.post('/', requirePermission('employees', 'create'), employeeController.createEmployee);

/**
 * @route   GET /api/employees/user/:userId
 * @desc    Get employee by User ID
 * @access  Private (employees:read)
 */
router.get('/user/:userId', requirePermission('employees', 'read'), employeeController.getEmployeeByUserId);

/**
 * @route   PUT /api/employees/user/:userId/profile
 * @desc    Update employee profile by User ID (self-update)
 * @access  Private (employees:read) - Only own profile or employees:update for others
 */
router.put('/user/:userId/profile', (req, res, next) => {
    // Allow users to update their own profile
    if (parseInt(req.params.userId) === req.user.id) {
        return next();
    }
    return requirePermission('employees', 'update')(req, res, next);
}, employeeController.updateEmployeeProfile);

/**
 * @route   GET /api/employees/:id
 * @desc    Get employee by ID
 * @access  Private (employees:read)
 */
router.get('/:id', requirePermission('employees', 'read'), employeeController.getEmployeeById);

/**
 * @route   PUT /api/employees/:id
 * @desc    Update employee
 * @access  Private (employees:update)
 */
router.put('/:id', requirePermission('employees', 'update'), employeeController.updateEmployee);

/**
 * @route   DELETE /api/employees/:id
 * @desc    Delete/Deactivate employee
 * @access  Private (employees:delete)
 */
router.delete('/:id', requirePermission('employees', 'delete'), employeeController.deleteEmployee);

// ==================== DOCUMENT MANAGEMENT ====================

/**
 * @route   GET /api/employees/:userId/documents
 * @desc    Get all documents for an employee
 * @access  Private (employees:read or own documents)
 */
router.get('/:userId/documents', (req, res, next) => {
    if (parseInt(req.params.userId) === req.user.id) {
        return next();
    }
    return requirePermission('employees', 'read')(req, res, next);
}, employeeDocumentController.getAllDocuments);

/**
 * @route   POST /api/employees/:userId/documents/:documentType
 * @desc    Upload a document
 * @access  Private (own documents or employees:update)
 * @param   documentType - pan_document, aadhaar_document, education_certificates, relieving_letter, passport_photo
 */
router.post('/:userId/documents/:documentType', (req, res, next) => {
    if (parseInt(req.params.userId) === req.user.id) {
        return next();
    }
    return requirePermission('employees', 'update')(req, res, next);
}, employeeDocumentController.uploadDocument);

/**
 * @route   GET /api/employees/:userId/documents/:documentType
 * @desc    Download a document
 * @access  Private (own documents or employees:read)
 */
router.get('/:userId/documents/:documentType', (req, res, next) => {
    if (parseInt(req.params.userId) === req.user.id) {
        return next();
    }
    return requirePermission('employees', 'read')(req, res, next);
}, employeeDocumentController.downloadDocument);

/**
 * @route   GET /api/employees/:userId/documents/:documentType/view
 * @desc    View a document inline
 * @access  Private (own documents or employees:read)
 */
router.get('/:userId/documents/:documentType/view', (req, res, next) => {
    if (parseInt(req.params.userId) === req.user.id) {
        return next();
    }
    return requirePermission('employees', 'read')(req, res, next);
}, employeeDocumentController.viewDocument);

/**
 * @route   DELETE /api/employees/:userId/documents/:documentType
 * @desc    Delete a document
 * @access  Private (own documents or employees:update)
 */
router.delete('/:userId/documents/:documentType', (req, res, next) => {
    if (parseInt(req.params.userId) === req.user.id) {
        return next();
    }
    return requirePermission('employees', 'update')(req, res, next);
}, employeeDocumentController.deleteDocument);

module.exports = router;
