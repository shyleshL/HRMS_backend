/**
 * Employee Cache Service
 * 
 * Caches employee biometric_id lookups to reduce database load
 * Uses in-memory cache with TTL (can be upgraded to Redis)
 */

const prisma = require('../config/prisma');
const config = require('../config/biometric');

// In-memory cache: Map<biometricId, {employee, timestamp}>
const employeeCache = new Map();

// Clean up expired entries periodically
setInterval(() => {
    const now = Date.now();
    const ttlMs = config.EMPLOYEE_CACHE_TTL_SECONDS * 1000;
    
    for (const [key, value] of employeeCache.entries()) {
        if (now - value.timestamp > ttlMs) {
            employeeCache.delete(key);
        }
    }
}, 300000); // Clean every 5 minutes

/**
 * Get employee by biometric ID (with caching)
 */
const getEmployeeByBiometricId = async (biometricId) => {
    const numericId = parseInt(biometricId);
    if (isNaN(numericId)) return null;

    const cacheKey = `biometric_${numericId}`;
    const cached = employeeCache.get(cacheKey);

    // Check if cache is valid
    if (cached) {
        const age = Date.now() - cached.timestamp;
        if (age < config.EMPLOYEE_CACHE_TTL_SECONDS * 1000) {
            return cached.employee;
        }
        // Cache expired, remove it
        employeeCache.delete(cacheKey);
    }

    // Fetch from database
    try {
        const employee = await prisma.employees.findFirst({
            where: { 
                biometric_id: numericId, 
                is_active: true 
            }
        });

        if (employee) {
            // Cache the result
            employeeCache.set(cacheKey, {
                employee,
                timestamp: Date.now()
            });
        }

        return employee;
    } catch (error) {
        console.error(`Error fetching employee by biometric ID ${numericId}:`, error);
        return null;
    }
};

/**
 * Invalidate cache for an employee
 */
const invalidateEmployee = (employeeId) => {
    for (const [key, value] of employeeCache.entries()) {
        if (value.employee && value.employee.id === employeeId) {
            employeeCache.delete(key);
            break;
        }
    }
};

/**
 * Invalidate cache by biometric ID
 */
const invalidateByBiometricId = (biometricId) => {
    const cacheKey = `biometric_${biometricId}`;
    employeeCache.delete(cacheKey);
};

/**
 * Clear all cache
 */
const clearCache = () => {
    employeeCache.clear();
};

/**
 * Get cache stats
 */
const getCacheStats = () => {
    return {
        size: employeeCache.size,
        maxAge: config.EMPLOYEE_CACHE_TTL_SECONDS
    };
};

module.exports = {
    getEmployeeByBiometricId,
    invalidateEmployee,
    invalidateByBiometricId,
    clearCache,
    getCacheStats
};

