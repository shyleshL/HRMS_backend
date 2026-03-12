/**
 * Routes Index
 * Central export for all route modules
 */

const authRoutes = require('./authRoutes');
const mfaRoutes = require('./mfaRoutes');
const passwordResetRoutes = require('./passwordResetRoutes');
const userRoutes = require('./userRoutes');
const employeeRoutes = require('./employeeRoutes');
const departmentRoutes = require('./departmentRoutes');
const teamRoutes = require('./teamRoutes');
const leaveRoutes = require('./leaveRoutes');
const leavePolicyRoutes = require('./leavePolicyRoutes');
const attendanceRoutes = require('./attendanceRoutes');
const payrollRoutes = require('./payrollRoutes');
const engagementRoutes = require('./engagementRoutes');
const biometricRoutes = require('./biometricRoutes');
const timesheetRoutes = require('./timesheetRoutes');
const rosterRoutes = require('./rosterRoutes');
const roleRoutes = require('./roleRoutes');
const permissionRoutes = require('./permissionRoutes');
const calendarRoutes = require('./calendarRoutes');
const officeLocationRoutes = require('./officeLocationRoutes');
const faceRecognitionRoutes = require('./faceRecognitionRoutes');

module.exports = {
    authRoutes,
    mfaRoutes,
    passwordResetRoutes,
    userRoutes,
    employeeRoutes,
    departmentRoutes,
    teamRoutes,
    leaveRoutes,
    leavePolicyRoutes,
    attendanceRoutes,
    payrollRoutes,
    engagementRoutes,
    biometricRoutes,
    timesheetRoutes,
    rosterRoutes,
    roleRoutes,
    permissionRoutes,
    calendarRoutes,
    officeLocationRoutes,
    faceRecognitionRoutes
};
