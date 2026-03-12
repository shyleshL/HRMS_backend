const crypto = require('crypto');
const prisma = require('../config/prisma');
const bcrypt = require('bcryptjs');
const { sendPasswordResetEmail } = require('../utils/email');
const logger = require('../config/logger');
const { 
    validatePasswordComplexity, 
    validatePasswordNotMatchesUserInfo,
    checkPasswordHistory,
    savePasswordToHistory
} = require('../utils/password');
const { logAuthEvent } = require('../services/loginLogService');

/**
 * Request password reset - Generate token and send email
 */
const requestPasswordReset = async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ error: 'Email is required' });
        }

        logger.info('Password reset requested', { email });

        // Check if user exists
        const user = await prisma.users.findFirst({
            where: {
                email,
                is_active: true
            }
        });

        // Always return success to prevent email enumeration
        if (!user) {
            logger.warn('Password reset requested for non-existent email', { email });
            return res.json({
                message: 'If an account with that email exists, a password reset link has been sent.'
            });
        }

        // Generate reset token
        const resetToken = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes from now

        // Store reset token
        await prisma.password_reset_tokens.create({
            data: {
                user_id: user.id,
                token: resetToken,
                expires_at: expiresAt
            }
        });

        // Send reset email
        try {
            await sendPasswordResetEmail(user.email, resetToken);
            logger.info('Password reset email sent', { userId: user.id });
        } catch (emailError) {
            logger.error('Failed to send password reset email', {
                userId: user.id,
                error: emailError.message
            });
            return res.status(500).json({ error: 'Failed to send reset email' });
        }

        res.json({
            message: 'If an account with that email exists, a password reset link has been sent.'
        });

    } catch (error) {
        logger.error('Password reset request error', { error: error.message });
        res.status(500).json({ error: 'Error requesting password reset' });
    }
};

/**
 * Verify reset token validity
 */
const verifyResetToken = async (req, res) => {
    try {
        const { token } = req.params;

        if (!token) {
            return res.status(400).json({ error: 'Token is required' });
        }

        // Check if token exists and is valid
        const resetToken = await prisma.password_reset_tokens.findFirst({
            where: { token },
            include: {
                users: {
                    select: { email: true }
                }
            }
        });

        if (!resetToken) {
            logger.warn('Invalid password reset token', { token });
            return res.status(400).json({ error: 'Invalid or expired reset token' });
        }

        // Check if token has been used
        if (resetToken.used) {
            logger.warn('Used password reset token attempted', { token });
            return res.status(400).json({ error: 'This reset link has already been used' });
        }

        // Check if token has expired
        if (new Date() > new Date(resetToken.expires_at)) {
            logger.warn('Expired password reset token', { token });
            return res.status(400).json({ error: 'This reset link has expired' });
        }

        res.json({
            message: 'Token is valid',
            email: resetToken.users?.email
        });

    } catch (error) {
        logger.error('Token verification error', { error: error.message });
        res.status(500).json({ error: 'Error verifying reset token' });
    }
};

/**
 * Reset password with valid token
 */
const resetPassword = async (req, res) => {
    try {
        const { token, newPassword } = req.body;

        if (!token || !newPassword) {
            return res.status(400).json({ error: 'Token and new password are required' });
        }

        // Validate password complexity
        const complexityCheck = validatePasswordComplexity(newPassword);
        if (!complexityCheck.isValid) {
            return res.status(400).json({ 
                error: 'Password does not meet complexity requirements',
                details: complexityCheck.errors
            });
        }

        // Verify token
        const resetToken = await prisma.password_reset_tokens.findFirst({
            where: { token }
        });

        if (!resetToken) {
            return res.status(400).json({ error: 'Invalid or expired reset token' });
        }

        if (resetToken.used) {
            return res.status(400).json({ error: 'This reset link has already been used' });
        }

        if (new Date() > new Date(resetToken.expires_at)) {
            return res.status(400).json({ error: 'This reset link has expired' });
        }

        // Get user info for validation
        const user = await prisma.users.findUnique({
            where: { id: resetToken.user_id },
            include: {
                employees: {
                    select: { employee_code: true }
                }
            }
        });

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Check if password matches user info
        const userInfoCheck = validatePasswordNotMatchesUserInfo(
            newPassword, 
            user.email, 
            user.employees?.[0]?.employee_code
        );
        if (!userInfoCheck.isValid) {
            return res.status(400).json({ 
                error: 'Password validation failed',
                details: userInfoCheck.errors
            });
        }

        // Hash new password to check against history
        const hashedPassword = await bcrypt.hash(newPassword, 10);

        // Check password history (last 3 passwords)
        const historyCheck = await checkPasswordHistory(resetToken.user_id, newPassword);
        if (!historyCheck.isValid) {
            return res.status(400).json({ error: historyCheck.error });
        }

        // Save current password to history before updating
        await savePasswordToHistory(resetToken.user_id, user.password);

        // Update password, mark token as used, and update password_changed_at
        await prisma.$transaction([
            prisma.users.update({
                where: { id: resetToken.user_id },
                data: {
                    password: hashedPassword,
                    must_change_password: false,
                    password_changed_at: new Date(),
                    updated_at: new Date()
                }
            }),
            prisma.password_reset_tokens.update({
                where: { id: resetToken.id },
                data: { used: true }
            })
        ]);

        // Log password reset
        await logAuthEvent(req, {
            event: 'PASSWORD_CHANGED',
            status: 'SUCCESS',
            user_id: resetToken.user_id,
            method: 'PASSWORD_RESET'
        });

        logger.info('Password reset successful', { userId: resetToken.user_id });

        res.json({ message: 'Password reset successful. You can now login with your new password.' });

    } catch (error) {
        logger.error('Password reset error', { error: error.message });
        res.status(500).json({ error: 'Error resetting password' });
    }
};

module.exports = {
    requestPasswordReset,
    verifyResetToken,
    resetPassword,
};
