/**
 * Team Routes
 * 
 * Handles team management endpoints
 * Uses RBAC permission-based access control
 */

const express = require('express');
const router = express.Router();
const teamController = require('../controllers/teamController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// All routes require authentication
router.use(verifyToken);

/**
 * @route   GET /api/teams
 * @desc    Get all teams (supports ?department_id=X to filter by department)
 * @access  Private (teams:read)
 */
router.get('/', requirePermission('teams', 'read'), teamController.getAllTeams);

/**
 * @route   GET /api/teams/:id
 * @desc    Get team by ID with all members (manager, teamlead, employees)
 * @access  Private (teams:read)
 */
router.get('/:id', requirePermission('teams', 'read'), teamController.getTeamById);

/**
 * @route   POST /api/teams
 * @desc    Create new team
 * @access  Private (teams:create)
 */
router.post('/', requirePermission('teams', 'create'), teamController.createTeam);

/**
 * @route   PUT /api/teams/:id
 * @desc    Update team
 * @access  Private (teams:update)
 */
router.put('/:id', requirePermission('teams', 'update'), teamController.updateTeam);

/**
 * @route   DELETE /api/teams/:id
 * @desc    Delete team
 * @access  Private (teams:delete)
 */
router.delete('/:id', requirePermission('teams', 'delete'), teamController.deleteTeam);

module.exports = router;
