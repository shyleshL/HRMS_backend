/**
 * User Controller
 * 
 * Handles user management with RBAC integration
 * - Auto-creates employee record when user is created
 * - Enforces role hierarchy (HR can only create employee users)
 * - Sends welcome email with credentials on user creation
 */

const prisma = require('../config/prisma');
const bcrypt = require('bcryptjs');
const { sendWelcomeEmail } = require('../services/emailService');
const { generateSecurePassword } = require('../utils/password');

// Role hierarchy: admin > hr > employee
const roleHierarchy = {
    admin: 3,
    hr: 2,
    employee: 1
};

/**
 * Check if current user can assign a role to another user
 * Based on role hierarchy: admin > hr > employee
 */
const canAssignRole = (currentUserRole, targetRole) => {
    const currentLevel = roleHierarchy[currentUserRole] || 0;
    const targetLevel = roleHierarchy[targetRole] || 0;

    // Can only assign roles at or below your level
    // HR (level 2) can only assign employee (level 1)
    // Admin (level 3) can assign any role
    return currentLevel > targetLevel;
};

/**
 * Get all users
 * GET /api/users
 */
const getAllUsers = async (req, res) => {
    try {
        const { search, role, is_active = 'all' } = req.query;

        const where = {};

        if (search) {
            where.OR = [
                { email: { contains: search, mode: 'insensitive' } },
                {
                    employees: {
                        some: {
                            OR: [
                                { first_name: { contains: search, mode: 'insensitive' } },
                                { last_name: { contains: search, mode: 'insensitive' } },
                                { full_name: { contains: search, mode: 'insensitive' } }
                            ]
                        }
                    }
                }
            ];
        }

        if (role) {
            where.role = role;
        }

        if (is_active !== 'all') {
            where.is_active = is_active === 'true';
        }

        const users = await prisma.users.findMany({
            where,
            include: {
                employees: {
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        full_name: true,
                        employee_code: true,
                        profile_completed: true
                    }
                },
                roles: {
                    select: {
                        id: true,
                        name: true,
                        description: true
                    }
                }
            },
            orderBy: { created_at: 'desc' }
        });

        // Transform data
        const transformedUsers = users.map(user => ({
            id: user.id,
            email: user.email,
            role: user.roles?.name || user.role,
            role_id: user.role_id,
            role_description: user.roles?.description,
            is_active: user.is_active,
            created_at: user.created_at,
            updated_at: user.updated_at,
            employee_id: user.employees?.[0]?.id,
            first_name: user.employees?.[0]?.first_name,
            last_name: user.employees?.[0]?.last_name,
            full_name: user.employees?.[0]?.full_name,
            employee_code: user.employees?.[0]?.employee_code,
            profile_completed: user.employees?.[0]?.profile_completed || false,
            mfa_enabled: user.mfa_enabled || false
        }));

        res.json({ success: true, users: transformedUsers });

    } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({ success: false, error: 'Error fetching users' });
    }
};

/**
 * Get user by ID
 * GET /api/users/:id
 */
const getUserById = async (req, res) => {
    try {
        const { id } = req.params;

        const user = await prisma.users.findUnique({
            where: { id: parseInt(id) },
            include: {
                employees: true,
                roles: {
                    select: {
                        id: true,
                        name: true,
                        description: true,
                        permissions: true
                    }
                }
            }
        });

        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }

        // Remove password from response
        const { password, ...userWithoutPassword } = user;

        // Flatten employee details
        const response = {
            ...userWithoutPassword,
            role: user.roles?.name || user.role,
            role_description: user.roles?.description,
            permissions: user.roles?.permissions || {},
            employee: user.employees?.[0] || null
        };
        delete response.employees;
        delete response.roles;

        res.json({ success: true, user: response });

    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ success: false, error: 'Error fetching user' });
    }
};

/**
 * Create new user (auto-creates employee record)
 * POST /api/users
 */
const createUser = async (req, res) => {
    try {
        const {
            email,
            role = 'employee',
            first_name,
            last_name
        } = req.body;

        // Password is no longer accepted in payload - it's auto-generated
        if (req.body.password) {
            return res.status(400).json({
                success: false,
                error: 'Password should not be provided. A secure password will be auto-generated and sent via email.'
            });
        }

        if (!email) {
            return res.status(400).json({ success: false, error: 'Email is required' });
        }

        if (!first_name || !last_name) {
            return res.status(400).json({ success: false, error: 'First name and last name are required' });
        }

        const targetRole = role.toLowerCase();

        // Validate role exists in database
        const roleRecord = await prisma.roles.findUnique({
            where: { name: targetRole }
        });

        if (!roleRecord) {
            return res.status(400).json({
                success: false,
                error: `Role '${targetRole}' does not exist in the system.`
            });
        }

        // Check role hierarchy - HR can only create employee users
        const currentUserRole = req.user.role;
        if (!canAssignRole(currentUserRole, targetRole)) {
            return res.status(403).json({
                success: false,
                error: `You cannot create users with role '${targetRole}'. HR can only create employee users.`
            });
        }

        // Check if user exists
        const existingUser = await prisma.users.findUnique({
            where: { email }
        });

        if (existingUser) {
            return res.status(400).json({ success: false, error: 'User with this email already exists' });
        }

        // Check if employee with this email exists
        const existingEmployee = await prisma.employees.findUnique({
            where: { email }
        });

        if (existingEmployee) {
            return res.status(400).json({ success: false, error: 'Employee with this email already exists' });
        }

        // Generate secure random password (12+ chars, uppercase, lowercase, number, special char)
        const generatedPassword = generateSecurePassword();

        // Hash password
        const hashedPassword = await bcrypt.hash(generatedPassword, 10);

        const fullName = `${first_name} ${last_name}`;

        // Create user and employee in transaction
        const result = await prisma.$transaction(async (tx) => {
            // Create user with must_change_password = true
            const newUser = await tx.users.create({
                data: {
                    email,
                    password: hashedPassword,
                    role: targetRole,
                    role_id: roleRecord?.id,
                    is_active: true,
                    must_change_password: true  // Force password change on first login
                }
            });

            // Generate employee code INSIDE transaction with row locking to prevent race conditions
            // Use raw query with FOR UPDATE to lock the row until transaction completes
            // This ensures only one transaction can read the last employee at a time
            let nextNum = 1;

            try {
                const lastEmployeeResult = await tx.$queryRaw`
                    SELECT employee_code 
                    FROM employees 
                    ORDER BY id DESC 
                    LIMIT 1 
                    FOR UPDATE
                `;

                if (Array.isArray(lastEmployeeResult) && lastEmployeeResult.length > 0) {
                    const lastEmployee = lastEmployeeResult[0];
                    if (lastEmployee && lastEmployee.employee_code) {
                        const match = String(lastEmployee.employee_code).match(/EMP(\d+)/);
                        if (match) {
                            nextNum = parseInt(match[1]) + 1;
                        }
                    }
                }
            } catch (error) {
                // If table is empty or query fails, start with 1
                console.warn('Error querying last employee, starting with EMP00001:', error.message);
            }

            const employeeCode = `EMP${String(nextNum).padStart(5, '0')}`;

            // Auto-create employee record
            const newEmployee = await tx.employees.create({
                data: {
                    user_id: newUser.id,
                    employee_code: employeeCode,
                    first_name,
                    last_name,
                    full_name: fullName,
                    email,
                    is_active: true,
                    profile_completed: false
                }
            });

            return { user: newUser, employee: newEmployee };
        });

        // Send welcome email with auto-generated credentials (async, don't wait)
        const loginUrl = process.env.FRONTEND_URL ? `${process.env.FRONTEND_URL}/login` : '';
        sendWelcomeEmail(fullName, email, generatedPassword, loginUrl)
            .then(emailResult => {
                if (emailResult.success) {
                    console.log(`✅ Welcome email sent to ${email}`);
                } else {
                    console.log(`⚠️ Welcome email not sent to ${email}: ${emailResult.message || emailResult.error}`);
                }
            })
            .catch(err => {
                console.error(`❌ Error sending welcome email to ${email}:`, err.message);
            });

        res.status(201).json({
            success: true,
            message: 'User and employee created successfully. Welcome email sent!',
            user: {
                id: result.user.id,
                email: result.user.email,
                role: targetRole,
                role_id: roleRecord?.id,
                is_active: result.user.is_active,
                must_change_password: true,
                created_at: result.user.created_at
            },
            employee: {
                id: result.employee.id,
                employee_code: result.employee.employee_code,
                first_name: result.employee.first_name,
                last_name: result.employee.last_name,
                full_name: result.employee.full_name,
                email: result.employee.email,
                profile_completed: result.employee.profile_completed
            }
        });

    } catch (error) {
        console.error('Create user error:', error);
        res.status(500).json({ success: false, error: 'Error creating user: ' + error.message });
    }
};

/**
 * Update user
 * PUT /api/users/:id
 */
const updateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const { email, role, role_id, first_name, last_name } = req.body;

        const data = { updated_at: new Date() };

        // Handle role update with hierarchy check
        if (role || role_id) {
            let targetRole = role?.toLowerCase();

            if (role_id) {
                const roleRecord = await prisma.roles.findUnique({
                    where: { id: parseInt(role_id) }
                });
                if (roleRecord) {
                    targetRole = roleRecord.name;
                }
            }

            if (targetRole && !canAssignRole(req.user.role, targetRole)) {
                return res.status(403).json({
                    success: false,
                    error: `You cannot assign role '${targetRole}'. HR can only assign employee role.`
                });
            }

            if (targetRole) {
                data.role = targetRole;
                const roleRecord = await prisma.roles.findUnique({
                    where: { name: targetRole }
                });
                if (roleRecord) {
                    data.role_id = roleRecord.id;
                }
            }
        }

        if (email) {
            data.email = email;
        }

        try {
            const updatedUser = await prisma.$transaction(async (tx) => {
                // Update User
                const user = await tx.users.update({
                    where: { id: parseInt(id) },
                    data,
                    include: {
                        roles: { select: { name: true, description: true } }
                    }
                });

                // Update Employee details if provided
                if (first_name || last_name || email) {
                    const employeeUpdateData = { updated_at: new Date() };
                    if (first_name) employeeUpdateData.first_name = first_name;
                    if (last_name) employeeUpdateData.last_name = last_name;
                    if (first_name || last_name) {
                        // We need to fetch current name parts if only one is updated to construct full_name
                        // For simplicity, if we are here, we probably have both or one.
                        // Ideally we should fetch the existing employee to merge names correctly if partial update
                        // But let's assume partial updates might be sent.
                        const existingEmployee = await tx.employees.findUnique({ where: { user_id: parseInt(id) } });
                        const newFirstName = first_name || existingEmployee.first_name;
                        const newLastName = last_name || existingEmployee.last_name;
                        employeeUpdateData.full_name = `${newFirstName} ${newLastName}`;
                    }
                    if (email) employeeUpdateData.email = email;

                    await tx.employees.updateMany({
                        where: { user_id: parseInt(id) },
                        data: employeeUpdateData
                    });
                }

                // Fetch updated employee for response
                const updatedEmployee = await tx.employees.findUnique({ where: { user_id: parseInt(id) } });

                return { ...user, employee: updatedEmployee };
            });

            res.json({
                success: true,
                message: 'User updated successfully',
                user: {
                    id: updatedUser.id,
                    email: updatedUser.email,
                    role: updatedUser.roles?.name || updatedUser.role,
                    role_id: updatedUser.role_id,
                    is_active: updatedUser.is_active,
                    // Return employee details to frontend
                    first_name: updatedUser.employee?.first_name,
                    last_name: updatedUser.employee?.last_name,
                    full_name: updatedUser.employee?.full_name,
                    employee_code: updatedUser.employee?.employee_code
                }
            });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ success: false, error: 'User not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Update user error:', error);
        res.status(500).json({ success: false, error: 'Error updating user' });
    }
};

/**
 * Update user role (with hierarchy enforcement)
 * PUT /api/users/:id/role
 */
const updateUserRole = async (req, res) => {
    try {
        const { id } = req.params;
        const { role, role_id } = req.body;

        let targetRole = role?.toLowerCase();

        // If role_id is provided, get role name
        if (role_id) {
            const roleRecord = await prisma.roles.findUnique({
                where: { id: parseInt(role_id) }
            });
            if (!roleRecord) {
                return res.status(400).json({ success: false, error: 'Role not found' });
            }
            targetRole = roleRecord.name;
        }

        if (!targetRole) {
            return res.status(400).json({ success: false, error: 'Role name or role_id is required' });
        }

        // Validate role exists in database
        const roleRecord = await prisma.roles.findUnique({
            where: { name: targetRole }
        });

        if (!roleRecord) {
            return res.status(400).json({
                success: false,
                error: `Role '${targetRole}' does not exist in the system.`
            });
        }

        // Check role hierarchy
        if (!canAssignRole(req.user.role, targetRole)) {
            return res.status(403).json({
                success: false,
                error: `You cannot assign role '${targetRole}'. HR can only assign employee role.`
            });
        }

        // Consumed roleRecord from earlier validation at line 462


        try {
            const updatedUser = await prisma.users.update({
                where: { id: parseInt(id) },
                data: {
                    role: targetRole,
                    role_id: roleRecord?.id,
                    updated_at: new Date()
                },
                include: {
                    roles: { select: { name: true, description: true, permissions: true } }
                }
            });

            res.json({
                success: true,
                message: 'User role updated successfully',
                user: {
                    id: updatedUser.id,
                    email: updatedUser.email,
                    role: updatedUser.roles?.name || updatedUser.role,
                    role_id: updatedUser.role_id,
                    permissions: updatedUser.roles?.permissions
                }
            });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ success: false, error: 'User not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Update role error:', error);
        res.status(500).json({ success: false, error: 'Error updating user role' });
    }
};

/**
 * Toggle user status
 * PUT /api/users/:id/status
 */
const toggleUserStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { is_active } = req.body;

        try {
            // Update user and linked employee
            const result = await prisma.$transaction(async (tx) => {
                const user = await tx.users.update({
                    where: { id: parseInt(id) },
                    data: { is_active, updated_at: new Date() }
                });

                await tx.employees.updateMany({
                    where: { user_id: parseInt(id) },
                    data: { is_active, updated_at: new Date() }
                });

                return user;
            });

            res.json({
                success: true,
                message: `User ${is_active ? 'activated' : 'deactivated'} successfully`,
                user: {
                    id: result.id,
                    email: result.email,
                    is_active: result.is_active
                }
            });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ success: false, error: 'User not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Toggle status error:', error);
        res.status(500).json({ success: false, error: 'Error updating user status' });
    }
};

/**
 * Delete user (also deletes linked employee)
 * DELETE /api/users/:id
 */
const deleteUser = async (req, res) => {
    try {
        const { id } = req.params;

        // Don't allow deleting own account
        if (parseInt(id) === req.user.id) {
            return res.status(400).json({ success: false, error: 'Cannot delete your own account' });
        }

        try {
            // Employee will be deleted by cascade
            await prisma.users.delete({
                where: { id: parseInt(id) }
            });
            res.json({ success: true, message: 'User and employee deleted successfully' });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ success: false, error: 'User not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ success: false, error: 'Error deleting user' });
    }
};

module.exports = {
    getAllUsers,
    getUserById,
    createUser,
    updateUser,
    updateUserRole,
    toggleUserStatus,
    deleteUser,
    canAssignRole,
    roleHierarchy
};
