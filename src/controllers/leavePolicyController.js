const prisma = require('../config/prisma');

/**
 * Get all leave policies
 * Admin/HR can view all, employees can view active only
 */
const getAllLeavePolicies = async (req, res) => {
    try {
        const { is_active, category } = req.query;

        const where = {};

        // Employees can only see active policies
        if (req.user.role === 'employee') {
            where.is_active = true;
        } else if (is_active !== undefined) {
            where.is_active = is_active === 'true';
        }

        if (category) {
            where.category = category;
        }

        const policies = await prisma.leave_policies.findMany({
            where,
            include: {
                created_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                },
                updated_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                }
            },
            orderBy: [
                { is_active: 'desc' },
                { leave_type: 'asc' }
            ]
        });

        // Transform data
        const transformedPolicies = policies.map(policy => ({
            id: policy.id,
            leave_type: policy.leave_type,
            display_name: policy.display_name,
            description: policy.description,
            is_active: policy.is_active,
            category: policy.category,
            policy_config: policy.policy_config,
            created_by: policy.created_by_user ? {
                id: policy.created_by_user.id,
                email: policy.created_by_user.email
            } : null,
            updated_by: policy.updated_by_user ? {
                id: policy.updated_by_user.id,
                email: policy.updated_by_user.email
            } : null,
            created_at: policy.created_at,
            updated_at: policy.updated_at
        }));

        res.json({
            success: true,
            count: transformedPolicies.length,
            policies: transformedPolicies
        });

    } catch (error) {
        console.error('Get leave policies error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching leave policies'
        });
    }
};

/**
 * Get leave policy by ID
 */
const getLeavePolicyById = async (req, res) => {
    try {
        const { id } = req.params;

        const policy = await prisma.leave_policies.findUnique({
            where: { id: parseInt(id) },
            include: {
                created_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                },
                updated_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                }
            }
        });

        if (!policy) {
            return res.status(404).json({
                success: false,
                error: 'Leave policy not found'
            });
        }

        // Employees can only see active policies
        if (req.user.role === 'employee' && !policy.is_active) {
            return res.status(403).json({
                success: false,
                error: 'Access denied'
            });
        }

        const transformedPolicy = {
            id: policy.id,
            leave_type: policy.leave_type,
            display_name: policy.display_name,
            description: policy.description,
            is_active: policy.is_active,
            category: policy.category,
            policy_config: policy.policy_config,
            created_by: policy.created_by_user ? {
                id: policy.created_by_user.id,
                email: policy.created_by_user.email
            } : null,
            updated_by: policy.updated_by_user ? {
                id: policy.updated_by_user.id,
                email: policy.updated_by_user.email
            } : null,
            created_at: policy.created_at,
            updated_at: policy.updated_at
        };

        res.json({
            success: true,
            policy: transformedPolicy
        });

    } catch (error) {
        console.error('Get leave policy error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching leave policy'
        });
    }
};

/**
 * Get leave policy by leave_type
 */
const getLeavePolicyByType = async (req, res) => {
    try {
        const { leave_type } = req.params;

        const policy = await prisma.leave_policies.findUnique({
            where: { leave_type: leave_type.toUpperCase() },
            include: {
                created_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                },
                updated_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                }
            }
        });

        if (!policy) {
            return res.status(404).json({
                success: false,
                error: 'Leave policy not found'
            });
        }

        // Employees can only see active policies
        if (req.user.role === 'employee' && !policy.is_active) {
            return res.status(403).json({
                success: false,
                error: 'Access denied'
            });
        }

        const transformedPolicy = {
            id: policy.id,
            leave_type: policy.leave_type,
            display_name: policy.display_name,
            description: policy.description,
            is_active: policy.is_active,
            category: policy.category,
            policy_config: policy.policy_config,
            created_by: policy.created_by_user ? {
                id: policy.created_by_user.id,
                email: policy.created_by_user.email
            } : null,
            updated_by: policy.updated_by_user ? {
                id: policy.updated_by_user.id,
                email: policy.updated_by_user.email
            } : null,
            created_at: policy.created_at,
            updated_at: policy.updated_at
        };

        res.json({
            success: true,
            policy: transformedPolicy
        });

    } catch (error) {
        console.error('Get leave policy by type error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching leave policy'
        });
    }
};

/**
 * Create new leave policy
 * Admin/HR only
 */
const createLeavePolicy = async (req, res) => {
    try {
        const {
            leave_type,
            display_name,
            description,
            is_active = true,
            category = 'PAID',
            policy_config = {}
        } = req.body;

        // Validation
        if (!leave_type || !display_name) {
            return res.status(400).json({
                success: false,
                error: 'Leave type and display name are required'
            });
        }

        // Check if leave_type already exists
        const existing = await prisma.leave_policies.findUnique({
            where: { leave_type: leave_type.toUpperCase() }
        });

        if (existing) {
            return res.status(400).json({
                success: false,
                error: 'Leave type already exists'
            });
        }

        // Validate policy_config structure
        if (typeof policy_config !== 'object') {
            return res.status(400).json({
                success: false,
                error: 'Policy config must be an object'
            });
        }

        const newPolicy = await prisma.leave_policies.create({
            data: {
                leave_type: leave_type.toUpperCase(),
                display_name,
                description,
                is_active,
                category,
                policy_config: policy_config,
                created_by: req.user.id,
                updated_by: req.user.id
            },
            include: {
                created_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                },
                updated_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                }
            }
        });

        res.status(201).json({
            success: true,
            message: 'Leave policy created successfully',
            policy: {
                id: newPolicy.id,
                leave_type: newPolicy.leave_type,
                display_name: newPolicy.display_name,
                description: newPolicy.description,
                is_active: newPolicy.is_active,
                category: newPolicy.category,
                policy_config: newPolicy.policy_config,
                created_by: newPolicy.created_by_user ? {
                    id: newPolicy.created_by_user.id,
                    email: newPolicy.created_by_user.email
                } : null,
                updated_by: newPolicy.updated_by_user ? {
                    id: newPolicy.updated_by_user.id,
                    email: newPolicy.updated_by_user.email
                } : null,
                created_at: newPolicy.created_at,
                updated_at: newPolicy.updated_at
            }
        });

    } catch (error) {
        console.error('Create leave policy error:', error);
        res.status(500).json({
            success: false,
            error: 'Error creating leave policy'
        });
    }
};

/**
 * Update leave policy
 * Admin/HR only
 */
const updateLeavePolicy = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            display_name,
            description,
            is_active,
            category,
            policy_config
        } = req.body;

        // Check if policy exists
        const existing = await prisma.leave_policies.findUnique({
            where: { id: parseInt(id) }
        });

        if (!existing) {
            return res.status(404).json({
                success: false,
                error: 'Leave policy not found'
            });
        }

        // Build update data
        const updateData = {
            updated_by: req.user.id,
            updated_at: new Date()
        };

        if (display_name !== undefined) updateData.display_name = display_name;
        if (description !== undefined) updateData.description = description;
        if (is_active !== undefined) updateData.is_active = is_active;
        if (category !== undefined) updateData.category = category;
        if (policy_config !== undefined) {
            if (typeof policy_config !== 'object') {
                return res.status(400).json({
                    success: false,
                    error: 'Policy config must be an object'
                });
            }
            // Merge with existing config
            updateData.policy_config = {
                ...existing.policy_config,
                ...policy_config
            };
        }

        const updatedPolicy = await prisma.leave_policies.update({
            where: { id: parseInt(id) },
            data: updateData,
            include: {
                created_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                },
                updated_by_user: {
                    select: {
                        id: true,
                        email: true
                    }
                }
            }
        });

        res.json({
            success: true,
            message: 'Leave policy updated successfully',
            policy: {
                id: updatedPolicy.id,
                leave_type: updatedPolicy.leave_type,
                display_name: updatedPolicy.display_name,
                description: updatedPolicy.description,
                is_active: updatedPolicy.is_active,
                category: updatedPolicy.category,
                policy_config: updatedPolicy.policy_config,
                created_by: updatedPolicy.created_by_user ? {
                    id: updatedPolicy.created_by_user.id,
                    email: updatedPolicy.created_by_user.email
                } : null,
                updated_by: updatedPolicy.updated_by_user ? {
                    id: updatedPolicy.updated_by_user.id,
                    email: updatedPolicy.updated_by_user.email
                } : null,
                created_at: updatedPolicy.created_at,
                updated_at: updatedPolicy.updated_at
            }
        });

    } catch (error) {
        console.error('Update leave policy error:', error);
        res.status(500).json({
            success: false,
            error: 'Error updating leave policy'
        });
    }
};

/**
 * Delete leave policy (soft delete by setting is_active = false)
 * Admin only (HR cannot delete)
 */
const deleteLeavePolicy = async (req, res) => {
    try {
        const { id } = req.params;

        const policy = await prisma.leave_policies.findUnique({
            where: { id: parseInt(id) }
        });

        if (!policy) {
            return res.status(404).json({
                success: false,
                error: 'Leave policy not found'
            });
        }

        // Soft delete - set is_active to false
        await prisma.leave_policies.update({
            where: { id: parseInt(id) },
            data: {
                is_active: false,
                updated_by: req.user.id,
                updated_at: new Date()
            }
        });

        res.json({
            success: true,
            message: 'Leave policy deactivated successfully'
        });

    } catch (error) {
        console.error('Delete leave policy error:', error);
        res.status(500).json({
            success: false,
            error: 'Error deleting leave policy'
        });
    }
};

/**
 * Get active leave policies only
 * Public endpoint for employees
 */
const getActiveLeavePolicies = async (req, res) => {
    try {
        const policies = await prisma.leave_policies.findMany({
            where: {
                is_active: true
            },
            select: {
                id: true,
                leave_type: true,
                display_name: true,
                description: true,
                category: true,
                policy_config: true
            },
            orderBy: [
                { category: 'asc' },
                { leave_type: 'asc' }
            ]
        });

        res.json({
            success: true,
            count: policies.length,
            policies: policies
        });

    } catch (error) {
        console.error('Get active leave policies error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching active leave policies'
        });
    }
};

module.exports = {
    getAllLeavePolicies,
    getLeavePolicyById,
    getLeavePolicyByType,
    createLeavePolicy,
    updateLeavePolicy,
    deleteLeavePolicy,
    getActiveLeavePolicies
};

