/**
 * Payroll Routes
 * 
 * Handles payroll management endpoints
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const { verifyToken, requirePermission } = require('../middleware/auth');
const {
    runPayroll,
    submitPayroll,
    approvePayroll,
    rejectPayroll,
    lockPayroll,
    unlockPayroll,
    getPayrollRuns,
    getPayrollPreview,
    getEmployeePayslips,
    getPayslipById,
    updateSalaryStructure,
    getStatutoryRules,
    updateStatutoryRule,
    updateEmployeePayrollProfile,
    getEmployeePayrollProfile,
    getTaxSummary
} = require('../controllers/payrollController');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   POST /api/payroll/run
 * @desc    Create payroll draft for a month
 * @access  Private (payroll:manage)
 */
router.post('/run', requirePermission('payroll', 'manage'), runPayroll);

/**
 * @route   POST /api/payroll/submit/:runId
 * @desc    Submit payroll for approval
 * @access  Private (payroll:manage)
 */
router.post('/submit/:runId', requirePermission('payroll', 'manage'), submitPayroll);

/**
 * @route   POST /api/payroll/approve/:runId
 * @desc    Approve payroll
 * @access  Private (payroll:manage)
 */
router.post('/approve/:runId', requirePermission('payroll', 'manage'), approvePayroll);

/**
 * @route   POST /api/payroll/reject/:runId
 * @desc    Reject payroll
 * @access  Private (payroll:manage)
 */
router.post('/reject/:runId', requirePermission('payroll', 'manage'), rejectPayroll);

/**
 * @route   POST /api/payroll/lock/:runId
 * @desc    Lock payroll (final step)
 * @access  Private (payroll:manage)
 */
router.post('/lock/:runId', requirePermission('payroll', 'manage'), lockPayroll);

/**
 * @route   POST /api/payroll/unlock/:runId
 * @desc    Unlock payroll (admin only, for corrections)
 * @access  Private (payroll:manage) - Admin only in practice
 */
router.post('/unlock/:runId', requirePermission('payroll', 'manage'), unlockPayroll);

/**
 * @route   GET /api/payroll/runs
 * @desc    Get all payroll runs (with optional filters)
 * @access  Private (payroll:read)
 */
router.get('/runs', requirePermission('payroll', 'read'), getPayrollRuns);

/**
 * @route   GET /api/payroll/preview/:runId
 * @desc    Get payroll preview before submitting
 * @access  Private (payroll:read)
 */
router.get('/preview/:runId', requirePermission('payroll', 'read'), getPayrollPreview);

/**
 * @route   GET /api/payroll/employee/:employeeId
 * @desc    Get employee payslips
 * @access  Private (payroll:read)
 */
router.get('/employee/:employeeId', requirePermission('payroll', 'read'), getEmployeePayslips);

/**
 * @route   GET /api/payroll/payslip/:id
 * @desc    Get payslip by ID
 * @access  Private (payroll:read)
 */
router.get('/payslip/:id', requirePermission('payroll', 'read'), getPayslipById);

/**
 * @route   POST /api/payroll/structure
 * @desc    Create/Update salary structure
 * @access  Private (payroll:manage)
 */
router.post('/structure', requirePermission('payroll', 'manage'), updateSalaryStructure);

/**
 * @route   GET /api/payroll/statutory
 * @desc    Get statutory rules
 * @access  Private (payroll:read)
 */
router.get('/statutory', requirePermission('payroll', 'read'), getStatutoryRules);

/**
 * @route   PUT /api/payroll/statutory
 * @desc    Update statutory rule (supports JSON configuration for PT, TDS)
 * @access  Private (payroll:manage)
 */
router.put('/statutory', requirePermission('payroll', 'manage'), updateStatutoryRule);

/**
 * @route   POST /api/payroll/profile
 * @desc    Create/Update employee payroll profile
 * @access  Private (payroll:manage)
 */
router.post('/profile', requirePermission('payroll', 'manage'), updateEmployeePayrollProfile);

/**
 * @route   GET /api/payroll/profile/:employeeId
 * @desc    Get employee payroll profile
 * @access  Private (payroll:read)
 */
router.get('/profile/:employeeId', requirePermission('payroll', 'read'), getEmployeePayrollProfile);

/**
 * @route   GET /api/payroll/tax-summary/:employeeId/:year?
 * @desc    Get tax summary for Form 16
 * @access  Private (payroll:read)
 */
router.get('/tax-summary/:employeeId/:year?', requirePermission('payroll', 'read'), getTaxSummary);

module.exports = router;
