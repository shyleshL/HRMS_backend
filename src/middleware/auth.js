/**
 * Authentication & Authorization Middleware
 * 
 * Provides:
 * - JWT token verification
 * - Role-based access control (RBAC)
 * - Permission-based access control
 */

const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const jwtConfig = require('../config/jwt');

// Map HTTP methods to CRUD operations
const methodToCrud = {
    GET: 'read',
    POST: 'create',
    PUT: 'update',
    PATCH: 'update',
    DELETE: 'delete'
};

/**
 * Verify JWT token middleware
 * Validates token and attaches user to request
 */
const verifyToken = async (req, res, next) => {
    try {
        const authHeader = req.headers['authorization'];
        let token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

        // If no token in header, check query param (useful for images/downloads)
        if (!token && req.query.token) {
            token = req.query.token;
        }

        if (!token) {
            return res.status(401).json({ error: 'No token provided' });
        }

        const decoded = jwt.verify(token, jwtConfig.secret);

        // Get user from database with role information
        const user = await prisma.users.findUnique({
            where: { id: decoded.userId },
            select: {
                id: true,
                email: true,
                role: true,
                role_id: true,
                is_active: true,
                roles: {
                    select: {
                        id: true,
                        name: true,
                        permissions: true
                    }
                }
            }
        });

        if (!user) {
            return res.status(401).json({ error: 'User not found' });
        }

        if (!user.is_active) {
            return res.status(401).json({ error: 'User account is inactive' });
        }

        // Attach user and permissions to request
        req.user = {
            id: user.id,
            email: user.email,
            role: user.roles?.name || user.role, // Use new role name, fallback to legacy
            role_id: user.role_id,
            is_active: user.is_active,
            permissions: user.roles?.permissions || {}
        };

        next();
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ error: 'Token expired' });
        }
        if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({ error: 'Invalid token' });
        }
        console.error('Auth error:', error);
        return res.status(500).json({ error: 'Authentication error' });
    }
};

/**
 * Require specific permission for a module
 * Usage: requirePermission('employees', 'create')
 *        requirePermission('leaves', 'read')
 *        requirePermission('payroll', 'manage')
 * 
 * @param {string} module - Module name (e.g., 'employees', 'leaves', 'payroll')
 * @param {string} action - Action name ('create', 'read', 'update', 'delete', 'manage')
 */
const requirePermission = (module, action = null) => {
    return async (req, res, next) => {
        try {
            // If no user attached, require authentication first
            if (!req.user) {
                return res.status(401).json({ error: 'Authentication required' });
            }

            const userPermissions = req.user.permissions || {};

            // Admin with manage permission on module has full access
            if (userPermissions[module]?.manage === true) {
                return next();
            }

            // Determine required action
            const requiredAction = action || methodToCrud[req.method] || 'read';

            // Check if user has the required permission
            const modulePerms = userPermissions[module];

            if (!modulePerms) {
                return res.status(403).json({
                    error: `Access denied: No permissions for module '${module}'`
                });
            }

            if (!modulePerms[requiredAction]) {
                return res.status(403).json({
                    error: `Access denied: No '${requiredAction}' permission for module '${module}'`
                });
            }

            next();
        } catch (error) {
            console.error('Permission check error:', error);
            return res.status(500).json({ error: 'Authorization error' });
        }
    };
};

/**
 * Require any of the specified permissions
 * Usage: requireAnyPermission(['employees:read', 'departments:read'])
 */
const requireAnyPermission = (permissionList) => {
    return async (req, res, next) => {
        try {
            if (!req.user) {
                return res.status(401).json({ error: 'Authentication required' });
            }

            const userPermissions = req.user.permissions || {};

            for (const perm of permissionList) {
                const [module, action] = perm.split(':');
                const modulePerms = userPermissions[module];

                if (modulePerms?.manage === true || modulePerms?.[action] === true) {
                    return next();
                }
            }

            return res.status(403).json({
                error: 'Access denied: Insufficient permissions'
            });
        } catch (error) {
            console.error('Permission check error:', error);
            return res.status(500).json({ error: 'Authorization error' });
        }
    };
};

/**
 * Require all of the specified permissions
 * Usage: requireAllPermissions(['employees:read', 'payroll:read'])
 */
const requireAllPermissions = (permissionList) => {
    return async (req, res, next) => {
        try {
            if (!req.user) {
                return res.status(401).json({ error: 'Authentication required' });
            }

            const userPermissions = req.user.permissions || {};

            for (const perm of permissionList) {
                const [module, action] = perm.split(':');
                const modulePerms = userPermissions[module];

                if (modulePerms?.manage !== true && modulePerms?.[action] !== true) {
                    return res.status(403).json({
                        error: `Access denied: Missing permission '${perm}'`
                    });
                }
            }

            next();
        } catch (error) {
            console.error('Permission check error:', error);
            return res.status(500).json({ error: 'Authorization error' });
        }
    };
};

/**
 * Require admin role (legacy support + new RBAC)
 */
const requireAdmin = (req, res, next) => {
    if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Access denied. Admin role required.' });
    }
    next();
};

/**
 * Require HR or Admin role (legacy support + new RBAC)
 */
const requireHR = (req, res, next) => {
    if (req.user.role !== 'hr' && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Access denied. HR or Admin role required.' });
    }
    next();
};

/**
 * Check if user is owner or has elevated privileges
 */
const requireOwnerOrHR = (req, res, next) => {
    const resourceUserId = parseInt(req.params.id);

    if (req.user.role === 'admin' || req.user.role === 'hr') {
        return next();
    }

    if (req.user.id === resourceUserId) {
        return next();
    }

    return res.status(403).json({ error: 'Access denied' });
};

/**
 * Grant access to specific roles (legacy support)
 */
const authorize = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                error: `User role ${req.user.role} is not authorized to access this route`
            });
        }
        next();
    };
};

/**
 * Check permission helper (for use in controllers)
 * Returns true if user has the specified permission
 */
const hasPermission = (user, module, action) => {
    const permissions = user.permissions || {};
    const modulePerms = permissions[module];

    if (!modulePerms) return false;
    if (modulePerms.manage === true) return true;
    return modulePerms[action] === true;
};

/**
 * Get user's accessible modules
 * Returns list of modules user has any access to
 */
const getAccessibleModules = (user) => {
    const permissions = user.permissions || {};
    const accessible = [];

    for (const [module, perms] of Object.entries(permissions)) {
        if (perms.read || perms.create || perms.update || perms.delete || perms.manage) {
            accessible.push(module);
        }
    }

    return accessible;
};

module.exports = {
    verifyToken,
    protect: verifyToken, // Alias
    requirePermission,
    requireAnyPermission,
    requireAllPermissions,
    authorize,
    requireAdmin,
    requireHR,
    requireOwnerOrHR,
    hasPermission,
    getAccessibleModules
};
