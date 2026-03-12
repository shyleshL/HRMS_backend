/**
 * Biometric System Configuration
 */

module.exports = {
    // Session limits
    INACTIVITY_THRESHOLD_MINUTES: parseInt(process.env.BIOMETRIC_INACTIVITY_MINUTES || '300'), // 5 hours
    MAX_SESSION_DURATION_HOURS: parseInt(process.env.BIOMETRIC_MAX_DURATION_HOURS || '14'), // 14 hours
    STANDARD_SHIFT_MINUTES: parseInt(process.env.BIOMETRIC_STANDARD_SHIFT_MINUTES || '525'), // 8h 45m

    // Timezone (default IST, can be overridden per employee)
    DEFAULT_TIMEZONE_OFFSET_MS: parseInt(process.env.BIOMETRIC_TIMEZONE_OFFSET_MS || '19800000'), // +05:30 in ms

    // Duplicate detection
    DUPLICATE_DETECTION_TTL_SECONDS: parseInt(process.env.BIOMETRIC_DUPLICATE_TTL || '300'), // 5 minutes

    // Cache settings
    EMPLOYEE_CACHE_TTL_SECONDS: parseInt(process.env.BIOMETRIC_EMPLOYEE_CACHE_TTL || '3600'), // 1 hour

    // Rate limiting
    RATE_LIMIT_WINDOW_MS: parseInt(process.env.BIOMETRIC_RATE_LIMIT_WINDOW || '60000'), // 1 minute
    RATE_LIMIT_MAX_REQUESTS: parseInt(process.env.BIOMETRIC_RATE_LIMIT_MAX || '100'), // per minute per IP

    // Request size limits
    MAX_REQUEST_SIZE: process.env.BIOMETRIC_MAX_REQUEST_SIZE || '10mb',
    
    // Batch processing
    CLEANUP_BATCH_SIZE: parseInt(process.env.BIOMETRIC_CLEANUP_BATCH_SIZE || '50'),

    // Device ID whitelist (optional, comma-separated)
    ALLOWED_DEVICE_IDS: process.env.BIOMETRIC_ALLOWED_DEVICES 
        ? process.env.BIOMETRIC_ALLOWED_DEVICES.split(',').map(id => id.trim())
        : null, // null means allow all

    // Error tracking
    ERROR_TRACKING_ENABLED: process.env.BIOMETRIC_ERROR_TRACKING !== 'false',
};

