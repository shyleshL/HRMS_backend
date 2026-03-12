/**
 * Password Utility Functions
 * 
 * Handles:
 * - Secure password generation
 * - Password complexity validation
 * - Password history management
 * - Password expiry checks
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');

/**
 * Generate a secure random password
 * Requirements: Exactly 12 characters, alphanumeric + one special character (@, #, $, &)
 */
const generateSecurePassword = () => {
    const length = 12;
    const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const lowercase = 'abcdefghijklmnopqrstuvwxyz';
    const numbers = '0123456789';
    const special = '@#$&'; // Only these 4 special characters allowed
    const alphanumeric = uppercase + lowercase + numbers; // All alphanumeric chars
    
    // Ensure at least one of each required character type
    let password = '';
    password += uppercase[Math.floor(Math.random() * uppercase.length)];
    password += lowercase[Math.floor(Math.random() * lowercase.length)];
    password += numbers[Math.floor(Math.random() * numbers.length)];
    password += special[Math.floor(Math.random() * special.length)]; // One special char from @, #, $, &
    
    // Fill the rest (8 more chars) with alphanumeric only
    for (let i = password.length; i < length; i++) {
        password += alphanumeric[Math.floor(Math.random() * alphanumeric.length)];
    }
    
    // Shuffle the password to avoid predictable pattern
    return password.split('').sort(() => Math.random() - 0.5).join('');
};

/**
 * Validate password complexity
 * Requirements:
 * - Minimum 8 characters
 * - At least 1 uppercase letter (A-Z)
 * - At least 1 lowercase letter (a-z)
 * - At least 1 number (0-9)
 * - At least 1 special character from: @, #, $, &
 * - No other special characters allowed
 */
const validatePasswordComplexity = (password) => {
    const errors = [];
    
    if (!password || password.length < 8) {
        errors.push('Password must be at least 8 characters long');
    }
    
    if (!/[A-Z]/.test(password)) {
        errors.push('Password must contain at least one uppercase letter (A-Z)');
    }
    
    if (!/[a-z]/.test(password)) {
        errors.push('Password must contain at least one lowercase letter (a-z)');
    }
    
    if (!/\d/.test(password)) {
        errors.push('Password must contain at least one number (0-9)');
    }
    
    // Only allow @, #, $, & as special characters
    if (!/[@#$&]/.test(password)) {
        errors.push('Password must contain at least one special character from: @, #, $, &');
    }
    
    // Check for disallowed special characters (any special char except @, #, $, &)
    if (/[!%^*()_+\-=\[\]{}|;:,.<>?]/.test(password)) {
        errors.push('Password can only contain these special characters: @, #, $, &. Other special characters are not allowed.');
    }
    
    return {
        isValid: errors.length === 0,
        errors
    };
};

/**
 * Check if password matches username, email, or employee ID
 */
const validatePasswordNotMatchesUserInfo = (password, email, employeeCode = null) => {
    const errors = [];
    
    if (!password || !email) {
        return { isValid: true, errors: [] };
    }
    
    const emailLocal = email.split('@')[0].toLowerCase();
    const passwordLower = password.toLowerCase();
    
    // Check if password contains email local part
    if (passwordLower.includes(emailLocal) || emailLocal.includes(passwordLower)) {
        errors.push('Password cannot match or contain your email address');
    }
    
    // Check if password matches full email
    if (passwordLower === email.toLowerCase()) {
        errors.push('Password cannot match your email address');
    }
    
    // Check if password matches employee code
    if (employeeCode && passwordLower === employeeCode.toLowerCase()) {
        errors.push('Password cannot match your employee ID');
    }
    
    return {
        isValid: errors.length === 0,
        errors
    };
};

/**
 * Check if password was used in last 3 passwords
 */
const checkPasswordHistory = async (userId, newPasswordHash) => {
    try {
        // Get last 3 passwords from history
        const recentPasswords = await prisma.password_history.findMany({
            where: { user_id: userId },
            orderBy: { created_at: 'desc' },
            take: 3,
            select: { password_hash: true }
        });
        
        // Check if new password matches any of the last 3
        for (const oldPassword of recentPasswords) {
            const isMatch = await bcrypt.compare(newPasswordHash, oldPassword.password_hash);
            if (isMatch) {
                return {
                    isValid: false,
                    error: 'Password cannot be reused. You must use a password that is different from your last 3 passwords.'
                };
            }
        }
        
        // Also check current password
        const user = await prisma.users.findUnique({
            where: { id: userId },
            select: { password: true }
        });
        
        if (user) {
            const isMatch = await bcrypt.compare(newPasswordHash, user.password);
            if (isMatch) {
                return {
                    isValid: false,
                    error: 'New password must be different from your current password'
                };
            }
        }
        
        return { isValid: true };
    } catch (error) {
        console.error('Error checking password history:', error);
        // If table doesn't exist yet, allow password change
        return { isValid: true };
    }
};

/**
 * Save password to history (keep last 3)
 */
const savePasswordToHistory = async (userId, passwordHash) => {
    try {
        // Save new password to history
        await prisma.password_history.create({
            data: {
                user_id: userId,
                password_hash: passwordHash
            }
        });
        
        // Get all passwords for this user, ordered by date
        const allPasswords = await prisma.password_history.findMany({
            where: { user_id: userId },
            orderBy: { created_at: 'desc' },
            select: { id: true }
        });
        
        // Keep only last 3, delete older ones
        if (allPasswords.length > 3) {
            const toDelete = allPasswords.slice(3);
            const idsToDelete = toDelete.map(p => p.id);
            
            await prisma.password_history.deleteMany({
                where: {
                    id: { in: idsToDelete }
                }
            });
        }
    } catch (error) {
        // If table doesn't exist, just log warning
        console.warn('Password history table may not exist:', error.message);
    }
};

/**
 * Check if password has expired (90 days)
 */
const isPasswordExpired = (passwordChangedAt) => {
    if (!passwordChangedAt) {
        return true; // If never changed, consider expired
    }
    
    const now = new Date();
    const changedAt = new Date(passwordChangedAt);
    const daysSinceChange = (now - changedAt) / (1000 * 60 * 60 * 24);
    
    return daysSinceChange >= 90;
};

/**
 * Get days until password expires
 */
const getDaysUntilPasswordExpiry = (passwordChangedAt) => {
    if (!passwordChangedAt) {
        return 0;
    }
    
    const now = new Date();
    const changedAt = new Date(passwordChangedAt);
    const daysSinceChange = (now - changedAt) / (1000 * 60 * 60 * 24);
    const daysRemaining = 90 - daysSinceChange;
    
    return Math.max(0, Math.ceil(daysRemaining));
};

module.exports = {
    generateSecurePassword,
    validatePasswordComplexity,
    validatePasswordNotMatchesUserInfo,
    checkPasswordHistory,
    savePasswordToHistory,
    isPasswordExpired,
    getDaysUntilPasswordExpiry
};

