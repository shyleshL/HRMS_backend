/**
 * Error Tracking Service for Biometric System
 * 
 * Tracks failed punches and processing errors for monitoring
 */

const prisma = require('../config/prisma');
const config = require('../config/biometric');

/**
 * Track a processing error
 */
const trackError = async (errorType, errorMessage, context = {}) => {
    if (!config.ERROR_TRACKING_ENABLED) {
        return;
    }

    try {
        // Log to console
        console.error(`[BIOMETRIC_ERROR] ${errorType}:`, errorMessage, context);

        // Optionally store in database for analysis
        // You could create a biometric_errors table for this
        // For now, we'll just log and optionally track in session_logs
        
        // If there's a session_id in context, log it there
        if (context.sessionId) {
            await prisma.biometric_session_logs.create({
                data: {
                    session_id: context.sessionId,
                    action: 'ERROR',
                    timestamp: new Date(),
                    details: `${errorType}: ${errorMessage}`
                }
            }).catch(err => {
                // Don't fail if error tracking fails
                console.error('Failed to log error:', err);
            });
        }
    } catch (error) {
        // Silent fail - don't let error tracking break the system
        console.error('Error tracking failed:', error);
    }
};

/**
 * Track a failed punch
 */
const trackFailedPunch = async (biometricId, timestamp, errorMessage, rawData) => {
    await trackError('FAILED_PUNCH', errorMessage, {
        biometricId,
        timestamp,
        rawData: rawData?.substring(0, 100) // Limit size
    });
};

/**
 * Track a duplicate punch attempt
 */
const trackDuplicatePunch = async (biometricId, timestamp, fingerprint) => {
    await trackError('DUPLICATE_PUNCH', 'Duplicate punch detected', {
        biometricId,
        timestamp,
        fingerprint: fingerprint?.substring(0, 50)
    });
};

/**
 * Track a database error
 */
const trackDatabaseError = async (operation, error, context = {}) => {
    await trackError('DATABASE_ERROR', error.message, {
        operation,
        ...context
    });
};

module.exports = {
    trackError,
    trackFailedPunch,
    trackDuplicatePunch,
    trackDatabaseError
};

