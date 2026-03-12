/**
 * Rate Limiting Middleware
 * 
 * Simple in-memory rate limiter (for device endpoints)
 * Can be upgraded to Redis for distributed systems
 */

const config = require('../config/biometric');

// Store: Map<ip, {count, resetTime}>
const rateLimitStore = new Map();

// Clean up old entries periodically
setInterval(() => {
    const now = Date.now();
    for (const [ip, data] of rateLimitStore.entries()) {
        if (now > data.resetTime) {
            rateLimitStore.delete(ip);
        }
    }
}, 60000); // Clean every minute

/**
 * Rate limiting middleware for biometric device endpoints
 */
const biometricRateLimiter = (req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    const now = Date.now();
    
    // Get or create rate limit data for this IP
    let rateLimitData = rateLimitStore.get(ip);
    
    if (!rateLimitData || now > rateLimitData.resetTime) {
        // Reset or initialize
        rateLimitData = {
            count: 0,
            resetTime: now + config.RATE_LIMIT_WINDOW_MS
        };
        rateLimitStore.set(ip, rateLimitData);
    }
    
    rateLimitData.count++;
    
    // Check if limit exceeded
    if (rateLimitData.count > config.RATE_LIMIT_MAX_REQUESTS) {
        return res.status(429).type('text/plain').send('RATE_LIMIT_EXCEEDED');
    }
    
    // Add rate limit headers
    res.set({
        'X-RateLimit-Limit': config.RATE_LIMIT_MAX_REQUESTS,
        'X-RateLimit-Remaining': Math.max(0, config.RATE_LIMIT_MAX_REQUESTS - rateLimitData.count),
        'X-RateLimit-Reset': new Date(rateLimitData.resetTime).toISOString()
    });
    
    next();
};

module.exports = {
    biometricRateLimiter
};

