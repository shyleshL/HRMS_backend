/**
 * Role Controller
 * 
 * Handles role management for RBAC
 * - CRUD operations for roles
 * - Permission assignment to roles
 */

const prisma = require('../config/prisma');

/**
 * Get all roles
 * GET /api/roles
 */
const getAllRoles = async (req, res) => {
    try {
        const { is_active } = req.query;
        
        const where = {};
        if (is_active !== undefined) {
            where.is_active = is_active === 'true';
        }
        
        const roles = await prisma.roles.findMany({
            where,
            include: {
                _count: {
                    select: { users: true }
                }
            },
            orderBy: { name: 'asc' }
        });
        
        // Transform to include user count
        const transformedRoles = roles.map(role => ({
            ...role,
            user_count: role._count.users,
            _count: undefined
        }));
        
        res.json({
            success: true,
            count: transformedRoles.length,
            data: transformedRoles
        });
        
    } catch (error) {
        console.error('Error getting roles:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get role by ID
 * GET /api/roles/:id
 */
const getRoleById = async (req, res) => {
    try {
        const { id } = req.params;
        
        const role = await prisma.roles.findUnique({
            where: { id: parseInt(id) },
            include: {
                users: {
                    select: {
                        id: true,
                        email: true,
                        is_active: true
                    }
                }
            }
        });
        
        if (!role) {
            return res.status(404).json({ success: false, error: 'Role not found' });
        }
        
        res.json({ success: true, data: role });
        
    } catch (error) {
        console.error('Error getting role:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Create a new role
 * POST /api/roles
 */
const createRole = async (req, res) => {
    try {
        const { name, description, permissions } = req.body;
        
        if (!name) {
            return res.status(400).json({
                success: false,
                error: 'Role name is required'
            });
        }
        
        // Check if role already exists
        const existing = await prisma.roles.findUnique({
            where: { name: name.toLowerCase() }
        });
        
        if (existing) {
            return res.status(400).json({
                success: false,
                error: 'Role with this name already exists'
            });
        }
        
        const role = await prisma.roles.create({
            data: {
                name: name.toLowerCase(),
                description,
                permissions: permissions || {}
            }
        });
        
        res.status(201).json({
            success: true,
            message: 'Role created successfully',
            data: role
        });
        
    } catch (error) {
        console.error('Error creating role:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Update a role
 * PUT /api/roles/:id
 */
const updateRole = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description, permissions, is_active } = req.body;
        
        const existingRole = await prisma.roles.findUnique({
            where: { id: parseInt(id) }
        });
        
        if (!existingRole) {
            return res.status(404).json({ success: false, error: 'Role not found' });
        }
        
        // Prevent modifying admin role name
        if (existingRole.name === 'admin' && name && name.toLowerCase() !== 'admin') {
            return res.status(400).json({
                success: false,
                error: 'Cannot rename the admin role'
            });
        }
        
        const updateData = { updated_at: new Date() };
        if (name !== undefined) updateData.name = name.toLowerCase();
        if (description !== undefined) updateData.description = description;
        if (permissions !== undefined) updateData.permissions = permissions;
        if (is_active !== undefined) updateData.is_active = is_active;
        
        const updatedRole = await prisma.roles.update({
            where: { id: parseInt(id) },
            data: updateData
        });
        
        res.json({
            success: true,
            message: 'Role updated successfully',
            data: updatedRole
        });
        
    } catch (error) {
        if (error.code === 'P2002') {
            return res.status(400).json({
                success: false,
                error: 'Role with this name already exists'
            });
        }
        console.error('Error updating role:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Delete a role
 * DELETE /api/roles/:id
 */
const deleteRole = async (req, res) => {
    try {
        const { id } = req.params;
        
        const role = await prisma.roles.findUnique({
            where: { id: parseInt(id) },
            include: {
                _count: { select: { users: true } }
            }
        });
        
        if (!role) {
            return res.status(404).json({ success: false, error: 'Role not found' });
        }
        
        // Prevent deleting system roles
        if (['admin', 'hr', 'employee'].includes(role.name)) {
            return res.status(400).json({
                success: false,
                error: 'Cannot delete system roles (admin, hr, employee)'
            });
        }
        
        // Check if role has users
        if (role._count.users > 0) {
            return res.status(400).json({
                success: false,
                error: `Cannot delete role. ${role._count.users} user(s) are assigned to this role.`
            });
        }
        
        await prisma.roles.delete({
            where: { id: parseInt(id) }
        });
        
        res.json({
            success: true,
            message: 'Role deleted successfully'
        });
        
    } catch (error) {
        console.error('Error deleting role:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Update role permissions
 * PUT /api/roles/:id/permissions
 */
const updateRolePermissions = async (req, res) => {
    try {
        const { id } = req.params;
        const { permissions } = req.body;
        
        if (!permissions || typeof permissions !== 'object') {
            return res.status(400).json({
                success: false,
                error: 'Permissions object is required'
            });
        }
        
        const role = await prisma.roles.findUnique({
            where: { id: parseInt(id) }
        });
        
        if (!role) {
            return res.status(404).json({ success: false, error: 'Role not found' });
        }
        
        const updatedRole = await prisma.roles.update({
            where: { id: parseInt(id) },
            data: {
                permissions,
                updated_at: new Date()
            }
        });
        
        res.json({
            success: true,
            message: 'Role permissions updated successfully',
            data: updatedRole
        });
        
    } catch (error) {
        console.error('Error updating role permissions:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get role permissions matrix
 * GET /api/roles/permissions-matrix
 */
const getPermissionsMatrix = async (req, res) => {
    try {
        const [roles, permissions] = await Promise.all([
            prisma.roles.findMany({
                where: { is_active: true },
                orderBy: { name: 'asc' }
            }),
            prisma.permissions.findMany({
                where: { is_active: true },
                orderBy: { name: 'asc' }
            })
        ]);
        
        // Build matrix
        const matrix = roles.map(role => ({
            role_id: role.id,
            role_name: role.name,
            role_description: role.description,
            permissions: permissions.map(perm => ({
                permission_id: perm.id,
                permission_name: perm.name,
                module: perm.module,
                access: role.permissions[perm.name] || {
                    create: false,
                    read: false,
                    update: false,
                    delete: false,
                    manage: false
                }
            }))
        }));
        
        res.json({
            success: true,
            data: {
                roles: roles.map(r => ({ id: r.id, name: r.name, description: r.description })),
                permissions: permissions.map(p => ({ id: p.id, name: p.name, module: p.module })),
                matrix
            }
        });
        
    } catch (error) {
        console.error('Error getting permissions matrix:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Assign role to user
 * POST /api/roles/assign
 */
const assignRoleToUser = async (req, res) => {
    try {
        const { user_id, role_id } = req.body;
        
        if (!user_id || !role_id) {
            return res.status(400).json({
                success: false,
                error: 'User ID and Role ID are required'
            });
        }
        
        // Verify role exists
        const role = await prisma.roles.findUnique({
            where: { id: parseInt(role_id) }
        });
        
        if (!role) {
            return res.status(404).json({ success: false, error: 'Role not found' });
        }
        
        // Verify user exists
        const user = await prisma.users.findUnique({
            where: { id: parseInt(user_id) }
        });
        
        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }
        
        // Update user's role
        const updatedUser = await prisma.users.update({
            where: { id: parseInt(user_id) },
            data: {
                role_id: parseInt(role_id),
                role: role.name, // Keep legacy field in sync
                updated_at: new Date()
            },
            select: {
                id: true,
                email: true,
                role: true,
                role_id: true,
                roles: {
                    select: { name: true, description: true }
                }
            }
        });
        
        res.json({
            success: true,
            message: 'Role assigned successfully',
            data: updatedUser
        });
        
    } catch (error) {
        console.error('Error assigning role:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

module.exports = {
    getAllRoles,
    getRoleById,
    createRole,
    updateRole,
    deleteRole,
    updateRolePermissions,
    getPermissionsMatrix,
    assignRoleToUser
};

