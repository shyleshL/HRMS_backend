/**
 * Login Log Service
 * 
 * Handles comprehensive logging of authentication events
 * for security monitoring, audit trails, and compliance
 */

const prisma = require('../config/prisma');
const logger = require('../config/logger');

/**
 * Parse User-Agent string to extract device information
 */
const parseUserAgent = (userAgent) => {
    if (!userAgent) {
        return {
            device: 'Unknown',
            browser: 'Unknown',
            os: 'Unknown',
            device_type: 'unknown'
        };
    }

    const ua = userAgent.toLowerCase();
    
    // Browser detection
    let browser = 'Unknown';
    if (ua.includes('chrome') && !ua.includes('edg')) browser = 'Chrome';
    else if (ua.includes('firefox')) browser = 'Firefox';
    else if (ua.includes('safari') && !ua.includes('chrome')) browser = 'Safari';
    else if (ua.includes('edg')) browser = 'Edge';
    else if (ua.includes('opera') || ua.includes('opr')) browser = 'Opera';
    
    // OS detection
    let os = 'Unknown';
    let device_type = 'desktop';
    if (ua.includes('windows')) {
        os = 'Windows';
        if (ua.includes('mobile')) {
            os = 'Windows Mobile';
            device_type = 'mobile';
        }
    } else if (ua.includes('mac os x') || ua.includes('macintosh')) {
        os = 'macOS';
    } else if (ua.includes('linux')) {
        os = 'Linux';
    } else if (ua.includes('android')) {
        os = 'Android';
        device_type = 'mobile';
    } else if (ua.includes('iphone') || ua.includes('ipad')) {
        os = ua.includes('ipad') ? 'iOS (iPad)' : 'iOS (iPhone)';
        device_type = ua.includes('ipad') ? 'tablet' : 'mobile';
    }
    
    // Device string (browser + OS)
    const device = `${browser} / ${os}`;
    
    return {
        device,
        browser,
        os,
        device_type
    };
};

/**
 * Get client IP address from request
 */
const getClientIP = (req) => {
    return req.ip || 
           req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
           req.headers['x-real-ip'] ||
           req.connection?.remoteAddress ||
           req.socket?.remoteAddress ||
           'Unknown';
};

/**
 * Calculate risk score based on various factors
 */
const calculateRiskScore = async (logData) => {
    let riskScore = 0;
    
    try {
        // Check for multiple failed attempts from same IP
        if (logData.status === 'FAILURE' && logData.ip_address) {
            const recentFailures = await prisma.login_logs.count({
                where: {
                    ip_address: logData.ip_address,
                    status: 'FAILURE',
                    created_at: {
                        gte: new Date(Date.now() - 15 * 60 * 1000) // Last 15 minutes
                    }
                }
            });
            
            if (recentFailures >= 5) riskScore += 50; // High risk
            else if (recentFailures >= 3) riskScore += 30; // Medium risk
        }
        
        // Check for multiple failed attempts for same user
        if (logData.status === 'FAILURE' && logData.user_id) {
            const userFailures = await prisma.login_logs.count({
                where: {
                    user_id: logData.user_id,
                    status: 'FAILURE',
                    created_at: {
                        gte: new Date(Date.now() - 15 * 60 * 1000) // Last 15 minutes
                    }
                }
            });
            
            if (userFailures >= 5) riskScore += 40; // High risk
            else if (userFailures >= 3) riskScore += 20; // Medium risk
        }
        
        // Check for login from new IP (if user_id exists)
        if (logData.user_id && logData.ip_address) {
            const previousLogins = await prisma.login_logs.findFirst({
                where: {
                    user_id: logData.user_id,
                    status: 'SUCCESS',
                    ip_address: {
                        not: logData.ip_address
                    }
                },
                orderBy: {
                    created_at: 'desc'
                }
            });
            
            // If last successful login was from different IP and recent
            if (previousLogins) {
                const timeDiff = Date.now() - new Date(previousLogins.created_at).getTime();
                if (timeDiff < 24 * 60 * 60 * 1000) { // Within 24 hours
                    riskScore += 15; // New IP within 24 hours
                }
            }
        }
    } catch (tableError) {
        // If login_logs table doesn't exist, return 0 risk score
        if (tableError.code === 'P2021' || tableError.message?.includes('does not exist')) {
            // Table doesn't exist, skip risk calculation
            return 0;
        }
        throw tableError;
    }
    
    return Math.min(riskScore, 100); // Cap at 100
};

/**
 * Determine alert type based on risk factors
 */
const determineAlertType = (logData, riskScore) => {
    if (riskScore >= 70) {
        return 'HIGH_RISK';
    }
    
    if (logData.attempt_count >= 5) {
        return 'BRUTE_FORCE_DETECTED';
    }
    
    if (logData.status === 'FAILURE' && logData.attempt_count >= 3) {
        return 'MULTIPLE_FAILURES';
    }
    
    // Check for suspicious IP patterns (can be enhanced)
    if (logData.ip_address && logData.ip_address.startsWith('0.0.0.0')) {
        return 'SUSPICIOUS_IP';
    }
    
    return null;
};

/**
 * Log authentication event to database
 * 
 * @param {Object} req - Express request object
 * @param {Object} logData - Log data object
 * @param {string} logData.event - Event type (LOGIN_ATTEMPT, MFA_OTP_SUCCESS, etc.)
 * @param {string} logData.status - SUCCESS or FAILURE
 * @param {string} [logData.method] - Authentication method (TOTP, BACKUP_CODE, etc.)
 * @param {number} [logData.user_id] - User ID
 * @param {string} [logData.email] - User email
 * @param {string} [logData.reason] - Failure reason
 * @param {string} [logData.session_id] - Session identifier
 * @param {boolean} [logData.mfa_required] - Whether MFA was required
 * @param {string} [logData.mfa_method] - MFA method used
 * @param {Object} [logData.metadata] - Additional metadata
 */
const logAuthEvent = async (req, logData) => {
    try {
        // Get client information
        const ipAddress = getClientIP(req);
        const userAgent = req.headers['user-agent'] || '';
        const deviceInfo = parseUserAgent(userAgent);
        
        // Calculate attempt count for this session/IP
        let attemptCount = 1;
        if (logData.session_id || ipAddress) {
            try {
                const recentAttempts = await prisma.login_logs.count({
                    where: {
                        OR: [
                            { session_id: logData.session_id },
                            { ip_address: ipAddress }
                        ],
                        created_at: {
                            gte: new Date(Date.now() - 15 * 60 * 1000) // Last 15 minutes
                        }
                    }
                });
                attemptCount = recentAttempts + 1;
            } catch (tableError) {
                // If login_logs table doesn't exist yet, just use 1
                if (tableError.code === 'P2021' || tableError.message?.includes('does not exist')) {
                    logger.warn('login_logs table does not exist, skipping attempt count', { error: tableError.message });
                    attemptCount = 1;
                } else {
                    throw tableError;
                }
            }
        }
        
        // Calculate risk score
        let riskScore = 0;
        try {
            riskScore = await calculateRiskScore({
                ...logData,
                ip_address: ipAddress,
                attempt_count: attemptCount
            });
        } catch (riskError) {
            // If login_logs table doesn't exist, risk score is 0
            if (riskError.code === 'P2021' || riskError.message?.includes('does not exist')) {
                logger.warn('login_logs table does not exist, risk score set to 0', { error: riskError.message });
                riskScore = 0;
            } else {
                throw riskError;
            }
        }
        
        // Determine alert type
        const alertType = determineAlertType({
            ...logData,
            attempt_count: attemptCount
        }, riskScore);
        
        // Create log entry (only if table exists)
        let loginLog = null;
        try {
            loginLog = await prisma.login_logs.create({
            data: {
                user_id: logData.user_id || null,
                event: logData.event,
                status: logData.status,
                method: logData.method || null,
                ip_address: ipAddress,
                user_agent: userAgent,
                device: deviceInfo.device,
                browser: deviceInfo.browser,
                os: deviceInfo.os,
                device_type: deviceInfo.device_type,
                session_id: logData.session_id || null,
                attempt_count: attemptCount,
                risk_score: riskScore,
                alert_type: alertType,
                reason: logData.reason || null,
                mfa_required: logData.mfa_required || false,
                mfa_method: logData.mfa_method || null,
                metadata: logData.metadata || {}
            }
            });
        } catch (createError) {
            // If login_logs table doesn't exist, just log to Winston
            if (createError.code === 'P2021' || createError.message?.includes('does not exist')) {
                logger.warn('login_logs table does not exist, skipping database log', { 
                    error: createError.message,
                    logData: { event: logData.event, status: logData.status, user_id: logData.user_id }
                });
                // Continue without database log
            } else {
                throw createError;
            }
        }
        
        // Log to Winston logger as well
        const logLevel = logData.status === 'FAILURE' ? 'warn' : 'info';
        logger[logLevel](`Login event: ${logData.event}`, {
            userId: logData.user_id,
            event: logData.event,
            status: logData.status,
            ip: ipAddress,
            riskScore,
            alertType
        });
        
        // If high risk, log as error for immediate attention
        if (riskScore >= 70 || alertType) {
            logger.error('High-risk login event detected', {
                userId: logData.user_id,
                event: logData.event,
                ip: ipAddress,
                riskScore,
                alertType,
                attemptCount
            });
        }
        
        return loginLog;
        
    } catch (error) {
        // Don't fail the request if logging fails, but log the error
        logger.error('Failed to log authentication event', {
            error: error.message,
            stack: error.stack,
            logData
        });
        return null;
    }
};

/**
 * Generate session ID
 */
const generateSessionId = () => {
    return `sess_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
};

module.exports = {
    logAuthEvent,
    generateSessionId,
    parseUserAgent,
    getClientIP
};

