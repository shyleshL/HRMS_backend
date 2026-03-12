/**
 * Duplicate Request Detection Service
 * 
 * Uses database-backed duplicate detection (works in distributed environments)
 * Optional Redis support if available
 */

const prisma = require('../config/prisma');
const config = require('../config/biometric');

// In-memory cache for request fingerprints (fallback, clears on restart)
// Used as a fast first-check before database lookup
const requestCache = new Map();

// Clean up cache periodically
setInterval(() => {
    const now = Date.now();
    for (const [key, timestamp] of requestCache.entries()) {
        if (now - timestamp > config.DUPLICATE_DETECTION_TTL_SECONDS * 1000) {
            requestCache.delete(key);
        }
    }
}, 60000); // Clean every minute

/**
 * Create a fingerprint for a request
 */
const createFingerprint = (deviceId, tableType, stamp, body) => {
    const bodyHash = typeof body === 'string' 
        ? body.substring(0, 100) 
        : JSON.stringify(body).substring(0, 100);
    return `${deviceId}_${tableType}_${stamp || ''}_${bodyHash}`;
};

/**
 * Check if request is a duplicate (database-backed with in-memory cache)
 */
const isDuplicate = async (fingerprint) => {
    // Fast in-memory check first (primary defense)
    if (requestCache.has(fingerprint)) {
        const cachedTime = requestCache.get(fingerprint);
        const age = Date.now() - cachedTime;
        // If cache entry is still valid, it's a duplicate
        if (age < config.DUPLICATE_DETECTION_TTL_SECONDS * 1000) {
            return true;
        }
        // Cache expired, remove it
        requestCache.delete(fingerprint);
    }

    // Database check - look for recent similar requests
    // This provides protection across server restarts and in distributed environments
    try {
        const cutoffTime = new Date(Date.now() - config.DUPLICATE_DETECTION_TTL_SECONDS * 1000);
        
        // Check for similar raw_data in recent logs
        // The unique constraint on biometric_logs will also prevent duplicates at DB level
        const recentLog = await prisma.biometric_logs.findFirst({
            where: {
                raw_data: { contains: fingerprint.substring(0, 50) },
                timestamp: { gte: cutoffTime }
            },
            orderBy: { timestamp: 'desc' },
            take: 1
        });

        if (recentLog) {
            // Found a recent similar request - likely duplicate
            requestCache.set(fingerprint, Date.now());
            return true;
        }

        // Not a duplicate
        requestCache.set(fingerprint, Date.now());
        return false;
    } catch (error) {
        console.error('Error checking duplicate:', error);
        // On error, allow request (fail open for availability)
        // But still cache it to prevent obvious duplicates
        requestCache.set(fingerprint, Date.now());
        return false;
    }
};

/**
 * Mark request as processed
 */
const markAsProcessed = async (fingerprint) => {
    requestCache.set(fingerprint, Date.now());
    // Database tracking handled by actual log insertion
};

/**
 * Clean up old fingerprints
 */
const cleanup = async () => {
    // Clean in-memory cache
    const now = Date.now();
    for (const [key, timestamp] of requestCache.entries()) {
        if (now - timestamp > config.DUPLICATE_DETECTION_TTL_SECONDS * 1000) {
            requestCache.delete(key);
        }
    }
};

module.exports = {
    createFingerprint,
    isDuplicate,
    markAsProcessed,
    cleanup
};

