/**
 * Roster Routes
 * 
 * Handles employee roster and schedule management
 * - CRUD operations for rosters
 * - Roster upload functionality
 * - Bulk operations
 * 
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const rosterController = require('../controllers/rosterController');
const { verifyToken, requirePermission } = require('../middleware/auth');
const prisma = require('../config/prisma');

// All routes require authentication
router.use(verifyToken);

/**
 * Middleware to check if user is HR or Manager
 * HR and Managers have full access to roster management
 */
const requireHROrManager = async (req, res, next) => {
    try {
        const user = req.user;
        
        // Check if user is HR or Admin
        if (user.role === 'hr' || user.role === 'admin') {
            return next();
        }
        
        // Check if user is a manager (has manage permission or is a team manager)
        if (user.permissions?.roster?.manage === true) {
            return next();
        }
        
        // Check if user is a team manager
        const isManager = await prisma.teams.findFirst({
            where: {
                OR: [
                    { manager_id: user.id },
                    { teamlead_id: user.id }
                ]
            }
        });
        
        if (isManager) {
            return next();
        }
        
        return res.status(403).json({
            error: 'Access denied. HR or Manager role required.'
        });
    } catch (error) {
        console.error('Error checking HR/Manager access:', error);
        return res.status(500).json({ error: 'Authorization error' });
    }
};

/**
 * @route   GET /api/roster
 * @desc    Get all rosters with pagination
 * @access  Private (roster:read)
 */
router.get('/', requirePermission('roster', 'read'), rosterController.getAllItems);

/**
 * @route   POST /api/roster
 * @desc    Create a new roster
 * @access  Private (HR/Manager: create, Employee: read only)
 */
router.post('/', requireHROrManager, rosterController.createItem);

/**
 * @route   POST /api/roster/roster
 * @desc    Upload roster (matching backend roster.route.js /roster endpoint)
 * @access  Private (HR/Manager only)
 */
router.post('/roster', requireHROrManager, rosterController.uploadRoster);

/**
 * @route   GET /api/roster/roster
 * @desc    Get all rosters (alias for compatibility with backend)
 * @access  Private (roster:read)
 */
router.get('/roster', requirePermission('roster', 'read'), rosterController.getAllItems);

/**
 * @route   POST /api/roster/bulk
 * @desc    Bulk create rosters
 * @access  Private (HR/Manager only)
 */
router.post('/bulk', requireHROrManager, rosterController.bulkCreateItems);

/**
 * @route   PUT /api/roster/bulk
 * @desc    Bulk update rosters
 * @access  Private (HR/Manager only)
 */
router.put('/bulk', requireHROrManager, rosterController.bulkUpdateItems);

/**
 * @route   DELETE /api/roster/bulk
 * @desc    Bulk delete rosters
 * @access  Private (HR/Manager only)
 */
router.delete('/bulk', requireHROrManager, rosterController.bulkDeleteItems);

/**
 * @route   POST /api/roster/shift
 * @desc    Add shift timing for a particular employee for a particular date
 * @access  Private (HR/Manager only)
 */
router.post('/shift', requireHROrManager, rosterController.addShift);

/**
 * @route   POST /api/roster/repeat-shift
 * @desc    Repeat shift timings for 1 week, 1 month, or 3 months
 * @access  Private (HR/Manager only)
 */
router.post('/repeat-shift', requireHROrManager, rosterController.repeatShift);

/**
 * @route   POST /api/roster/upload-excel
 * @desc    Upload roster from Excel file
 * @access  Private (HR/Manager only)
 */
router.post('/upload-excel', requireHROrManager, rosterController.uploadExcelMiddleware, rosterController.uploadRosterExcel);

/**
 * @route   GET /api/roster/employee/:employee_id
 * @desc    Get roster by employee ID
 * @access  Private (roster:read)
 */
router.get('/employee/:employee_id', requirePermission('roster', 'read'), rosterController.getRosterByEmployeeId);

/**
 * @route   PUT /api/roster/schedule/:schedule_id
 * @desc    Update a specific schedule entry
 * @access  Private (HR/Manager only)
 */
router.put('/schedule/:schedule_id', requireHROrManager, rosterController.updateSchedule);

/**
 * @route   DELETE /api/roster/schedule/:schedule_id
 * @desc    Delete a specific schedule entry
 * @access  Private (HR/Manager only)
 */
router.delete('/schedule/:schedule_id', requireHROrManager, rosterController.deleteSchedule);

/**
 * @route   GET /api/roster/:id
 * @desc    Get roster by ID
 * @access  Private (roster:read)
 */
router.get('/:id', requirePermission('roster', 'read'), rosterController.getItemById);

/**
 * @route   PUT /api/roster/:id
 * @desc    Update roster by ID
 * @access  Private (HR/Manager only)
 */
router.put('/:id', requireHROrManager, rosterController.updateItemById);

/**
 * @route   DELETE /api/roster/:id
 * @desc    Delete roster by ID
 * @access  Private (HR/Manager only)
 */
router.delete('/:id', requireHROrManager, rosterController.deleteItemById);

module.exports = router;
