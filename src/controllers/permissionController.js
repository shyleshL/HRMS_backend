/**
 * Permission Controller
 * 
 * Handles permission/module management for RBAC
 * - CRUD operations for permissions
 */

const prisma = require('../config/prisma');

/**
 * Get all permissions
 * GET /api/permissions
 */
const getAllPermissions = async (req, res) => {
    try {
        const { module, is_active } = req.query;
        
        const where = {};
        if (module) where.module = module;
        if (is_active !== undefined) {
            where.is_active = is_active === 'true';
        }
        
        const permissions = await prisma.permissions.findMany({
            where,
            orderBy: [{ module: 'asc' }, { name: 'asc' }]
        });
        
        res.json({
            success: true,
            count: permissions.length,
            data: permissions
        });
        
    } catch (error) {
        console.error('Error getting permissions:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get permission by ID
 * GET /api/permissions/:id
 */
const getPermissionById = async (req, res) => {
    try {
        const { id } = req.params;
        
        const permission = await prisma.permissions.findUnique({
            where: { id: parseInt(id) }
        });
        
        if (!permission) {
            return res.status(404).json({ success: false, error: 'Permission not found' });
        }
        
        res.json({ success: true, data: permission });
        
    } catch (error) {
        console.error('Error getting permission:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Create a new permission
 * POST /api/permissions
 */
const createPermission = async (req, res) => {
    try {
        const { name, description, module } = req.body;
        
        if (!name) {
            return res.status(400).json({
                success: false,
                error: 'Permission name is required'
            });
        }
        
        // Check if permission already exists
        const existing = await prisma.permissions.findUnique({
            where: { name: name.toLowerCase() }
        });
        
        if (existing) {
            return res.status(400).json({
                success: false,
                error: 'Permission with this name already exists'
            });
        }
        
        const permission = await prisma.permissions.create({
            data: {
                name: name.toLowerCase(),
                description,
                module
            }
        });
        
        res.status(201).json({
            success: true,
            message: 'Permission created successfully',
            data: permission
        });
        
    } catch (error) {
        console.error('Error creating permission:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Update a permission
 * PUT /api/permissions/:id
 */
const updatePermission = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description, module, is_active } = req.body;
        
        const existingPermission = await prisma.permissions.findUnique({
            where: { id: parseInt(id) }
        });
        
        if (!existingPermission) {
            return res.status(404).json({ success: false, error: 'Permission not found' });
        }
        
        const updateData = { updated_at: new Date() };
        if (name !== undefined) updateData.name = name.toLowerCase();
        if (description !== undefined) updateData.description = description;
        if (module !== undefined) updateData.module = module;
        if (is_active !== undefined) updateData.is_active = is_active;
        
        const updatedPermission = await prisma.permissions.update({
            where: { id: parseInt(id) },
            data: updateData
        });
        
        res.json({
            success: true,
            message: 'Permission updated successfully',
            data: updatedPermission
        });
        
    } catch (error) {
        if (error.code === 'P2002') {
            return res.status(400).json({
                success: false,
                error: 'Permission with this name already exists'
            });
        }
        console.error('Error updating permission:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Delete a permission
 * DELETE /api/permissions/:id
 */
const deletePermission = async (req, res) => {
    try {
        const { id } = req.params;
        
        const permission = await prisma.permissions.findUnique({
            where: { id: parseInt(id) }
        });
        
        if (!permission) {
            return res.status(404).json({ success: false, error: 'Permission not found' });
        }
        
        // Prevent deleting core permissions
        const corePermissions = ['users', 'employees', 'departments', 'leaves', 'attendance', 'payroll', 'roles', 'permissions'];
        if (corePermissions.includes(permission.name)) {
            return res.status(400).json({
                success: false,
                error: 'Cannot delete core system permissions'
            });
        }
        
        await prisma.permissions.delete({
            where: { id: parseInt(id) }
        });
        
        res.json({
            success: true,
            message: 'Permission deleted successfully'
        });
        
    } catch (error) {
        console.error('Error deleting permission:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get permissions grouped by module
 * GET /api/permissions/by-module
 */
const getPermissionsByModule = async (req, res) => {
    try {
        const permissions = await prisma.permissions.findMany({
            where: { is_active: true },
            orderBy: [{ module: 'asc' }, { name: 'asc' }]
        });
        
        // Group by module
        const grouped = permissions.reduce((acc, perm) => {
            const module = perm.module || 'Other';
            if (!acc[module]) {
                acc[module] = [];
            }
            acc[module].push(perm);
            return acc;
        }, {});
        
        res.json({
            success: true,
            data: grouped
        });
        
    } catch (error) {
        console.error('Error getting permissions by module:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

module.exports = {
    getAllPermissions,
    getPermissionById,
    createPermission,
    updatePermission,
    deletePermission,
    getPermissionsByModule
};

