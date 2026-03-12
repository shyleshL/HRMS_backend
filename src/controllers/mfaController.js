const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const bcrypt = require('bcryptjs');
const { sendMFABackupCodes } = require('../utils/email');
const logger = require('../config/logger');
const jwtConfig = require('../config/jwt');
const { logAuthEvent } = require('../services/loginLogService');

/**
 * Setup MFA for user - Generate secret and QR code
 */
const setupMFA = async (req, res) => {
    try {
        const userId = req.user.id;
        const { email } = req.user;

        logger.info('MFA setup initiated', { userId, email });

        // Generate secret
        const secret = speakeasy.generateSecret({
            name: `HRMS (${email})`,
            issuer: process.env.MFA_ISSUER || 'HRMS',
            length: 32,
        });

        // Generate QR code
        const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url);

        // Store secret temporarily (will be confirmed on verification)
        await prisma.users.update({
            where: { id: userId },
            data: { mfa_secret: secret.base32 }
        });

        // Log MFA setup initiation
        await logAuthEvent(req, {
            event: 'MFA_SETUP_INITIATED',
            status: 'SUCCESS',
            user_id: userId,
            method: 'TOTP'
        });

        logger.info('MFA secret generated', { userId });

        res.json({
            message: 'MFA setup initiated',
            secret: secret.base32,
            qrCode: qrCodeUrl,
            manualEntry: secret.base32, // For manual entry in authenticator apps
        });

    } catch (error) {
        logger.error('MFA setup error', { userId: req.user.id, error: error.message });
        
        // Log MFA setup failure
        await logAuthEvent(req, {
            event: 'MFA_SETUP_INITIATED',
            status: 'FAILURE',
            user_id: req.user.id,
            email: req.user.email,
            reason: error.message
        });
        
        res.status(500).json({ error: 'Error setting up MFA' });
    }
};

/**
 * Verify MFA code and enable MFA
 */
const verifyAndEnableMFA = async (req, res) => {
    try {
        const userId = req.user.id;
        const { token } = req.body;

        if (!token) {
            return res.status(400).json({ error: 'Verification code required' });
        }

        // Get user's secret
        const user = await prisma.users.findUnique({
            where: { id: userId },
            select: { mfa_secret: true }
        });

        if (!user || !user.mfa_secret) {
            return res.status(400).json({ error: 'MFA not set up' });
        }

        const secret = user.mfa_secret;

        // Verify token
        const verified = speakeasy.totp.verify({
            secret,
            encoding: 'base32',
            token,
            window: 2, // Allow 2 steps before and after for time sync issues
        });

        if (!verified) {
            logger.warn('Invalid MFA verification attempt', { userId });
            return res.status(400).json({ error: 'Invalid verification code' });
        }

        // Generate backup codes
        const backupCodes = [];
        for (let i = 0; i < 10; i++) {
            const code = Math.random().toString(36).substring(2, 10).toUpperCase();
            backupCodes.push(code);
        }

        // Hash backup codes before storing
        const hashedBackupCodes = await Promise.all(
            backupCodes.map(code => bcrypt.hash(code, 10))
        );

        // Enable MFA and store backup codes
        await prisma.users.update({
            where: { id: userId },
            data: {
                mfa_enabled: true,
                mfa_backup_codes: hashedBackupCodes
            }
        });

        // Log MFA enabled
        await logAuthEvent(req, {
            event: 'MFA_ENABLED',
            status: 'SUCCESS',
            user_id: userId,
            method: 'TOTP'
        });

        logger.info('MFA enabled successfully', { userId });

        // Send backup codes via email
        try {
            await sendMFABackupCodes(req.user.email, backupCodes);
        } catch (emailError) {
            logger.error('Failed to send backup codes email', { userId, error: emailError.message });
        }

        res.json({
            message: 'MFA enabled successfully',
            backupCodes, // Send once, user should save these
        });

    } catch (error) {
        logger.error('MFA enable error', { userId: req.user.id, error: error.message });
        res.status(500).json({ error: 'Error enabling MFA' });
    }
};

/**
 * Disable MFA for user
 */
const disableMFA = async (req, res) => {
    try {
        const userId = req.user.id;
        const { password } = req.body;

        if (!password) {
            return res.status(400).json({ error: 'Password required to disable MFA' });
        }

        // Verify password
        const user = await prisma.users.findUnique({
            where: { id: userId },
            select: { password: true }
        });

        const isValidPassword = await bcrypt.compare(password, user.password);

        if (!isValidPassword) {
            logger.warn('Invalid password attempt to disable MFA', { userId });
            return res.status(401).json({ error: 'Invalid password' });
        }

        // Disable MFA
        await prisma.users.update({
            where: { id: userId },
            data: {
                mfa_enabled: false,
                mfa_secret: null,
                mfa_backup_codes: []
            }
        });

        // Log MFA disabled
        await logAuthEvent(req, {
            event: 'MFA_DISABLED',
            status: 'SUCCESS',
            user_id: userId,
            method: 'PASSWORD'
        });

        logger.info('MFA disabled', { userId });

        res.json({ message: 'MFA disabled successfully' });

    } catch (error) {
        logger.error('MFA disable error', { userId: req.user.id, error: error.message });
        res.status(500).json({ error: 'Error disabling MFA' });
    }
};

/**
 * Verify MFA code during login and complete login process
 * This is the second step of two-step login flow
 */
const verifyMFALogin = async (req, res) => {
    try {
        const { userId, token, isBackupCode, session_id } = req.body;

        if (!userId || !token) {
            return res.status(400).json({ error: 'User ID and token required' });
        }

        // Get full user data with roles and backup codes
        const user = await prisma.users.findFirst({
            where: {
                id: parseInt(userId),
                mfa_enabled: true,
                is_active: true
            },
            select: {
                id: true,
                email: true,
                mfa_enabled: true,
                mfa_secret: true,
                mfa_backup_codes: true,
                must_change_password: true,
                role: true,
                role_id: true,
                roles: {
                    select: {
                        id: true,
                        name: true,
                        description: true,
                        permissions: true
                    }
                }
            }
        });

        if (!user) {
            return res.status(404).json({ error: 'User not found, MFA not enabled, or account is inactive' });
        }

        // Verify MFA code
        let verified = false;

        if (isBackupCode) {
            // Verify backup code
            const backupCodes = user.mfa_backup_codes || [];

            for (let i = 0; i < backupCodes.length; i++) {
                const isMatch = await bcrypt.compare(token, backupCodes[i]);
                if (isMatch) {
                    verified = true;
                    // Remove used backup code
                    backupCodes.splice(i, 1);
                    await prisma.users.update({
                        where: { id: userId },
                        data: { mfa_backup_codes: backupCodes }
                    });
                    // Log backup code used
                    await logAuthEvent(req, {
                        event: 'MFA_BACKUP_CODE_USED',
                        status: 'SUCCESS',
                        user_id: userId,
                        email: user.email,
                        method: 'BACKUP_CODE',
                        mfa_required: true,
                        mfa_method: 'BACKUP_CODE',
                        session_id: session_id || null
                    });
                    
                    logger.info('Backup code used for MFA login', { userId });
                    break;
                }
            }
        } else {
            // Verify TOTP token from Microsoft Authenticator
            verified = speakeasy.totp.verify({
                secret: user.mfa_secret,
                encoding: 'base32',
                token: token.toString(), // Ensure token is string
                window: 2, // Allow 2 time steps (60 seconds) before/after for clock sync
            });
        }

        if (!verified) {
            // Log failed MFA verification
            await logAuthEvent(req, {
                event: 'MFA_OTP_FAILED',
                status: 'FAILURE',
                user_id: user.id,
                email: user.email,
                method: isBackupCode ? 'BACKUP_CODE' : 'TOTP',
                reason: 'Invalid verification code',
                mfa_required: true,
                mfa_method: isBackupCode ? 'BACKUP_CODE' : 'TOTP',
                session_id: session_id || null
            });
            
            logger.warn('Invalid MFA login attempt', { userId, email: user.email });
            return res.status(401).json({ error: 'Invalid verification code. Please check your Microsoft Authenticator app and try again.' });
        }

        // Check if password change is required
        if (user.must_change_password) {
            // Generate a temporary token for password change only
            const tempToken = jwt.sign(
                {
                    userId: user.id,
                    email: user.email,
                    role: user.roles?.name || user.role,
                    purpose: 'password_change'
                },
                jwtConfig.secret,
                { expiresIn: '15m' }
            );

            logger.info('MFA verified but password change required', { userId });

            return res.json({
                password_change_required: true,
                user_id: user.id,
                email: user.email,
                temp_token: tempToken,
                message: 'MFA verified. Password change required. Please set a new password to continue.'
            });
        }

        // Get employee details if exists
        let employeeDetails = null;
        if (user.role === 'employee' || user.role === 'hr') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: user.id },
                include: { departments: true }
            });

            if (emp) {
                employeeDetails = {
                    ...emp,
                    department_name: emp.departments?.name
                };
            }
        }

        // Generate JWT token for successful login
        const loginToken = jwt.sign(
            {
                userId: user.id,
                email: user.email,
                role: user.roles?.name || user.role
            },
            jwtConfig.secret,
            { expiresIn: jwtConfig.expiresIn }
        );

        // Log successful MFA verification and login
        await logAuthEvent(req, {
            event: 'MFA_OTP_SUCCESS',
            status: 'SUCCESS',
            user_id: user.id,
            email: user.email,
            method: 'TOTP',
            mfa_required: true,
            mfa_method: 'TOTP',
            session_id: session_id || null,
            metadata: {
                role: user.roles?.name || user.role,
                has_employee_profile: !!employeeDetails
            }
        });

        logger.info('MFA login successful', { userId, email: user.email });

        // Return same format as regular login
        res.json({
            message: 'Login successful',
            token: loginToken,
            user: {
                id: user.id,
                email: user.email,
                role: user.roles?.name || user.role,
                role_id: user.role_id,
                permissions: user.roles?.permissions || {},
                employee: employeeDetails
            }
        });

    } catch (error) {
        logger.error('MFA login verification error', { error: error.message, stack: error.stack });
        res.status(500).json({ error: 'Error verifying MFA: ' + error.message });
    }
};

/**
 * Regenerate backup codes
 */
const regenerateBackupCodes = async (req, res) => {
    try {
        const userId = req.user.id;
        const { password } = req.body;

        if (!password) {
            return res.status(400).json({ error: 'Password required' });
        }

        // Verify password
        const user = await prisma.users.findUnique({
            where: { id: userId },
            select: { password: true }
        });

        const isValidPassword = await bcrypt.compare(password, user.password);

        if (!isValidPassword) {
            return res.status(401).json({ error: 'Invalid password' });
        }

        // Generate new backup codes
        const backupCodes = [];
        for (let i = 0; i < 10; i++) {
            const code = Math.random().toString(36).substring(2, 10).toUpperCase();
            backupCodes.push(code);
        }

        // Hash backup codes
        const hashedBackupCodes = await Promise.all(
            backupCodes.map(code => bcrypt.hash(code, 10))
        );

        // Update backup codes
        await prisma.users.update({
            where: { id: userId },
            data: { mfa_backup_codes: hashedBackupCodes }
        });

        logger.info('Backup codes regenerated', { userId });

        // Send backup codes via email
        try {
            await sendMFABackupCodes(req.user.email, backupCodes);
        } catch (emailError) {
            logger.error('Failed to send backup codes email', { userId, error: emailError.message });
        }

        res.json({
            message: 'Backup codes regenerated successfully',
            backupCodes,
        });

    } catch (error) {
        logger.error('Backup codes regeneration error', { userId: req.user.id, error: error.message });
        res.status(500).json({ error: 'Error regenerating backup codes' });
    }
};

module.exports = {
    setupMFA,
    verifyAndEnableMFA,
    disableMFA,
    verifyMFALogin,
    regenerateBackupCodes,
};
