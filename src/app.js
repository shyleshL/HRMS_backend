/**
 * Express Application Configuration
 * This module sets up the Express app with all middleware and routes
 */

const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');

// Import Routes
const {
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
} = require('./routes');

const app = express();

// Middleware for raw body parsing (needed for biometric device)
app.use('/api/biometric/iclock', express.text({ type: '*/*' }));
app.use('/api/biometric/iclock', (req, res, next) => {
    // Store raw body for biometric device processing
    if (typeof req.body === 'string') {
        req.rawBody = req.body;
    }
    next();
});

// CORS Configuration
app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);

        // Allow any localhost origin (http://localhost:PORT or http://127.0.0.1:PORT)
        if (origin.match(/^http:\/\/localhost:\d+$/) || origin.match(/^http:\/\/127\.0\.0\.1:\d+$/)) {
            return callback(null, true);
        }

        // Check allowed origins array if we had one, or just fail
        // For now, strict on non-localhost
        callback(new Error('Not allowed by CORS'));
    },
    credentials: true
}));

// Body Parser Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.text({ limit: '50mb', type: 'text/plain' }));

// Request logging middleware
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/mfa', mfaRoutes);
app.use('/api/password-reset', passwordResetRoutes);
app.use('/api/users', userRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/leave-policies', leavePolicyRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/engagement', engagementRoutes);
app.use('/api/biometric', biometricRoutes);
app.use('/api/timesheet', timesheetRoutes);
app.use('/api/roster', rosterRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/office-location', officeLocationRoutes);
app.use('/api/face', faceRecognitionRoutes);

// Health check
app.get('/health', (req, res) => {
    res.status(200).json({
        status: 'OK',
        message: 'HRMS Server is running',
        timestamp: new Date().toISOString()
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// Global error handling middleware
app.use((err, req, res, next) => {
    console.error('Error:', err.stack);
    res.status(err.status || 500).json({
        error: err.message || 'Something went wrong!',
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
});

module.exports = app;

