/**
 * Biometric Routes
 * 
 * Handles biometric device communication and attendance
 * - Device communication (no auth - device doesn't support JWT)
 * - Attendance endpoints (JWT required with RBAC)
 * - Overtime endpoints (JWT required with RBAC)
 * - System endpoints (biometric:manage required)
 */

const express = require('express');
const router = express.Router();
const biometricController = require('../controllers/biometricController');
const { verifyToken, requirePermission } = require('../middleware/auth');
const { biometricRateLimiter } = require('../middleware/rateLimiter');

// ==================== BIOMETRIC DEVICE ENDPOINTS (NO AUTH - Device Communication) ====================
// These endpoints receive data directly from the biometric device
// DO NOT add authentication - the device doesn't support JWT
// Rate limiting is applied to prevent DoS attacks

router.route('/iclock/cdata.aspx')
    .get(biometricRateLimiter, biometricController.devicePing)
    .post(biometricRateLimiter, biometricController.biometricDataPush);

router.route('/iclock/health.aspx')
    .get(biometricRateLimiter, biometricController.devicePing);

router.route('/iclock/:any')
    .get(biometricRateLimiter, biometricController.devicePing);

// ==================== ATTENDANCE ENDPOINTS (JWT Required with RBAC) ====================

/**
 * @route   GET /api/biometric/attendance/today
 * @desc    Get all attendance records for today
 * @access  Private (biometric:read)
 */
router.get('/attendance/today', verifyToken, requirePermission('biometric', 'read'), biometricController.getTodayAttendance);

/**
 * @route   GET /api/biometric/attendance/current/:employeeId
 * @desc    Get current active session for specific employee
 * @access  Private (biometric:read)
 */
router.get('/attendance/current/:employeeId', verifyToken, requirePermission('biometric', 'read'), biometricController.getCurrentSession);

/**
 * @route   GET /api/biometric/attendance/user/:employeeId
 * @desc    Get attendance history for employee
 * @access  Private (biometric:read)
 */
router.get('/attendance/user/:employeeId', verifyToken, requirePermission('biometric', 'read'), biometricController.getUserAttendance);

// ==================== OVERTIME ENDPOINTS (JWT Required with RBAC) ====================

/**
 * @route   GET /api/biometric/overtime/status/:employeeId
 * @desc    Get overtime status for employee
 * @access  Private (biometric:read)
 */
router.get('/overtime/status/:employeeId', verifyToken, requirePermission('biometric', 'read'), biometricController.getOvertimeStatus);

// ==================== SYSTEM ENDPOINTS (biometric:manage Required) ====================

/**
 * @route   GET /api/biometric/system/status
 * @desc    Get biometric system status and statistics
 * @access  Private (biometric:manage)
 */
router.get('/system/status', verifyToken, requirePermission('biometric', 'manage'), biometricController.getSystemStatus);

/**
 * @route   POST /api/biometric/system/cleanup
 * @desc    Manually trigger cleanup of inactive sessions
 * @access  Private (biometric:manage)
 */
router.post('/system/cleanup', verifyToken, requirePermission('biometric', 'manage'), biometricController.runCleanup);

module.exports = router;
