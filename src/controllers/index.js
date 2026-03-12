/**
 * Controllers Index
 * Central export for all controller modules
 */

const authController = require('./authController');
const mfaController = require('./mfaController');
const passwordResetController = require('./passwordResetController');
const userController = require('./userController');
const employeeController = require('./employeeController');
const departmentController = require('./departmentController');
const leaveController = require('./leaveController');
const leavePolicyController = require('./leavePolicyController');
const attendanceController = require('./attendanceController');
const payrollController = require('./payrollController');
const engagementController = require('./engagementController');
const biometricController = require('./biometricController');
const timesheetController = require('./timesheetController');
const rosterController = require('./rosterController');
const roleController = require('./roleController');
const permissionController = require('./permissionController');
const employeeDocumentController = require('./employeeDocumentController');

module.exports = {
    authController,
    mfaController,
    passwordResetController,
    userController,
    employeeController,
    departmentController,
    leaveController,
    leavePolicyController,
    attendanceController,
    payrollController,
    engagementController,
    biometricController,
    timesheetController,
    rosterController,
    roleController,
    permissionController,
    employeeDocumentController
};
