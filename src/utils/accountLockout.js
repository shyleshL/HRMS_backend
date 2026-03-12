/**
 * Account Lockout Utility
 * 
 * Handles:
 * - Account lockout after 5 failed attempts
 * - 30-minute lockout duration
 * - Resetting failed attempt count on successful login
 */

const prisma = require('../config/prisma');

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MINUTES = 30;

/**
 * Check if account is locked
 */
const isAccountLocked = (user) => {
    if (!user.locked_until) {
        return false;
    }
    
    const now = new Date();
    const lockedUntil = new Date(user.locked_until);
    
    // If lockout has expired, unlock the account
    if (now > lockedUntil) {
        return false;
    }
    
    return true;
};

/**
 * Get lockout remaining time in minutes
 */
const getLockoutRemainingTime = (lockedUntil) => {
    if (!lockedUntil) {
        return 0;
    }
    
    const now = new Date();
    const locked = new Date(lockedUntil);
    
    if (now > locked) {
        return 0;
    }
    
    const diffMs = locked - now;
    return Math.ceil(diffMs / (1000 * 60)); // Convert to minutes
};

/**
 * Increment failed login attempts and lock account if threshold reached
 */
const handleFailedLoginAttempt = async (userId) => {
    try {
        const user = await prisma.users.findUnique({
            where: { id: userId },
            select: { failed_login_attempts: true, locked_until: true }
        });
        
        if (!user) {
            return { isLocked: false, remainingMinutes: 0 };
        }
        
        // If account is already locked, check if lockout expired
        if (user.locked_until && new Date() > new Date(user.locked_until)) {
            // Lockout expired, reset attempts
            await prisma.users.update({
                where: { id: userId },
                data: {
                    failed_login_attempts: 1,
                    locked_until: null
                }
            });
            return { isLocked: false, remainingMinutes: 0 };
        }
        
        // If already locked, return lockout info
        if (user.locked_until && new Date() <= new Date(user.locked_until)) {
            const remaining = getLockoutRemainingTime(user.locked_until);
            return { isLocked: true, remainingMinutes: remaining };
        }
        
        // Increment failed attempts
        const newAttemptCount = (user.failed_login_attempts || 0) + 1;
        
        let updateData = {
            failed_login_attempts: newAttemptCount
        };
        
        // Lock account if threshold reached
        if (newAttemptCount >= MAX_FAILED_ATTEMPTS) {
            const lockoutUntil = new Date();
            lockoutUntil.setMinutes(lockoutUntil.getMinutes() + LOCKOUT_DURATION_MINUTES);
            
            updateData.locked_until = lockoutUntil;
            
            await prisma.users.update({
                where: { id: userId },
                data: updateData
            });
            
            return {
                isLocked: true,
                remainingMinutes: LOCKOUT_DURATION_MINUTES,
                message: `Account locked due to ${MAX_FAILED_ATTEMPTS} failed login attempts. Please try again after ${LOCKOUT_DURATION_MINUTES} minutes.`
            };
        } else {
            await prisma.users.update({
                where: { id: userId },
                data: updateData
            });
            
            return {
                isLocked: false,
                remainingMinutes: 0,
                attemptsRemaining: MAX_FAILED_ATTEMPTS - newAttemptCount
            };
        }
    } catch (error) {
        console.error('Error handling failed login attempt:', error);
        return { isLocked: false, remainingMinutes: 0 };
    }
};

/**
 * Reset failed login attempts on successful login
 */
const resetFailedLoginAttempts = async (userId) => {
    try {
        await prisma.users.update({
            where: { id: userId },
            data: {
                failed_login_attempts: 0,
                locked_until: null
            }
        });
    } catch (error) {
        console.error('Error resetting failed login attempts:', error);
    }
};

module.exports = {
    isAccountLocked,
    getLockoutRemainingTime,
    handleFailedLoginAttempt,
    resetFailedLoginAttempts,
    MAX_FAILED_ATTEMPTS,
    LOCKOUT_DURATION_MINUTES
};

