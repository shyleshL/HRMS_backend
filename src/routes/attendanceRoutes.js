/**
 * Attendance Routes
 * 
 * Handles attendance management endpoints (manual clock-in/out)
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/attendance/stats
 * @desc    Get attendance statistics
 * @access  Private (attendance:read)
 */
router.get('/stats', requirePermission('attendance', 'read'), attendanceController.getAttendanceStats);

/**
 * @route   GET /api/attendance
 * @desc    Get all attendance records
 * @access  Private (attendance:read)
 */
router.get('/', requirePermission('attendance', 'read'), attendanceController.getAllAttendance);

/**
 * @route   GET /api/attendance/:id
 * @desc    Get attendance by ID
 * @access  Private (attendance:read)
 */
router.get('/:id', requirePermission('attendance', 'read'), attendanceController.getAttendanceById);

/**
 * @route   POST /api/attendance/clock-in
 * @desc    Clock in (Step 1: Location verification, returns face_verification_required if needed)
 * @access  Private (attendance:create)
 */
router.post('/clock-in', requirePermission('attendance', 'create'), attendanceController.clockIn);

/**
 * @route   POST /api/attendance/clock-in-final
 * @desc    Final clock-in after face verification (Step 2)
 * @access  Private (attendance:create)
 */
router.post('/clock-in-final', requirePermission('attendance', 'create'), attendanceController.clockInWithFaceVerification);

/**
 * @route   POST /api/attendance/clock-out
 * @desc    Clock out
 * @access  Private (attendance:update)
 */
router.post('/clock-out', requirePermission('attendance', 'update'), attendanceController.clockOut);

/**
 * @route   POST /api/attendance/mark
 * @desc    Mark attendance (HR/Admin)
 * @access  Private (attendance:manage)
 */
router.post('/mark', requirePermission('attendance', 'manage'), attendanceController.markAttendance);

/**
 * @route   PUT /api/attendance/:id
 * @desc    Update attendance
 * @access  Private (attendance:manage)
 */
router.put('/:id', requirePermission('attendance', 'manage'), attendanceController.updateAttendance);

/**
 * @route   DELETE /api/attendance/:id
 * @desc    Delete attendance
 * @access  Private (attendance:delete)
 */
router.delete('/:id', requirePermission('attendance', 'delete'), attendanceController.deleteAttendance);

module.exports = router;
