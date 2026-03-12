/**
 * Employee Controller
 * 
 * Handles employee management with extended fields:
 * - Personal information (name, DOB, blood group, marital status, etc.)
 * - Address information (current and permanent)
 * - Identity documents (Aadhaar, PAN, UAN, ESI)
 * - Bank details
 * - Document uploads (via employeeDocumentController)
 */

const prisma = require('../config/prisma');

/**
 * Get all employees with pagination and filters
 * GET /api/employees
 */
const getAllEmployees = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = '',
            department_id,
            is_active = 'true',
            profile_completed
        } = req.query;

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const take = parseInt(limit);

        // Build where clause
        const where = {};

        if (search) {
            where.OR = [
                { first_name: { contains: search, mode: 'insensitive' } },
                { last_name: { contains: search, mode: 'insensitive' } },
                { full_name: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { employee_code: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } }
            ];
        }

        if (department_id) {
            where.department_id = parseInt(department_id);
        }

        if (is_active !== 'all') {
            where.is_active = is_active === 'true';
        }

        if (profile_completed !== undefined) {
            where.profile_completed = profile_completed === 'true';
        }

        // Get total count and data in parallel
        const [total, employees] = await Promise.all([
            prisma.employees.count({ where }),
            prisma.employees.findMany({
                where,
                skip,
                take,
                orderBy: { created_at: 'desc' },
                include: {
                    departments: {
                        select: { name: true }
                    },
                    users: {
                        select: { email: true, role: true, is_active: true }
                    }
                }
            })
        ]);

        // Transform data
        const transformedEmployees = employees.map(emp => ({
            ...emp,
            department_name: emp.departments?.name,
            user_email: emp.users?.email,
            role: emp.users?.role,
            user_active: emp.users?.is_active
        }));

        res.json({
            success: true,
            employees: transformedEmployees,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                totalPages: Math.ceil(total / limit)
            }
        });

    } catch (error) {
        console.error('Get employees error:', error);
        res.status(500).json({ success: false, error: 'Error fetching employees' });
    }
};

/**
 * Get employee by ID
 * GET /api/employees/:id
 */
const getEmployeeById = async (req, res) => {
    try {
        const { id } = req.params;

        const employee = await prisma.employees.findUnique({
            where: { id: parseInt(id) },
            include: {
                departments: {
                    select: { id: true, name: true }
                },
                users: {
                    select: { id: true, email: true, role: true, is_active: true }
                }
            }
        });

        if (!employee) {
            return res.status(404).json({ success: false, error: 'Employee not found' });
        }

        // Transform data
        const transformedEmployee = {
            ...employee,
            department_name: employee.departments?.name,
            user_email: employee.users?.email,
            role: employee.users?.role,
            user_active: employee.users?.is_active,
            // Document URLs
            documents: {
                pan_document: employee.pan_document ? `/api/employees/${employee.user_id}/documents/pan_document` : null,
                aadhaar_document: employee.aadhaar_document ? `/api/employees/${employee.user_id}/documents/aadhaar_document` : null,
                education_certificates: employee.education_certificates ? `/api/employees/${employee.user_id}/documents/education_certificates` : null,
                relieving_letter: employee.relieving_letter ? `/api/employees/${employee.user_id}/documents/relieving_letter` : null,
                passport_photo: employee.passport_photo ? `/api/employees/${employee.user_id}/documents/passport_photo` : null
            }
        };

        res.json({ success: true, employee: transformedEmployee });

    } catch (error) {
        console.error('Get employee error:', error);
        res.status(500).json({ success: false, error: 'Error fetching employee' });
    }
};

/**
 * Get employee by User ID
 * GET /api/employees/user/:userId
 */
const getEmployeeByUserId = async (req, res) => {
    try {
        const { userId } = req.params;

        let employee = await prisma.employees.findUnique({
            where: { user_id: parseInt(userId) },
            include: {
                departments: {
                    select: { id: true, name: true }
                },
                users: {
                    select: { id: true, email: true, role: true, is_active: true, role_id: true }
                }
            }
        });

        // SELF-HEALING: If employee record doesn't exist but user does, create it
        if (!employee) {
            const user = await prisma.users.findUnique({
                where: { id: parseInt(userId) }
            });

            if (!user) {
                return res.status(404).json({ success: false, error: 'User not found' });
            }

            // Create basic employee record
            // Use split email or generic names if not available
            const nameParts = user.email.split('@')[0].split('.');
            const firstName = nameParts[0].charAt(0).toUpperCase() + nameParts[0].slice(1);
            const lastName = nameParts[1] ? (nameParts[1].charAt(0).toUpperCase() + nameParts[1].slice(1)) : 'User';

            employee = await prisma.employees.create({
                data: {
                    user_id: user.id,
                    employee_code: `EMP-${user.id}${Math.floor(Math.random() * 1000)}`,
                    first_name: firstName,
                    last_name: lastName,
                    full_name: `${firstName} ${lastName}`,
                    email: user.email,
                    is_active: true,
                    profile_completed: false
                },
                include: {
                    departments: {
                        select: { id: true, name: true }
                    },
                    users: {
                        select: { id: true, email: true, role: true, is_active: true }
                    }
                }
            });

            console.log(`Auto-created employee record for user ${userId}`);
        }

        // Transform data
        const transformedEmployee = {
            ...employee,
            department_name: employee.departments?.name,
            user_email: employee.users?.email,
            role: employee.users?.role,
            user_active: employee.users?.is_active,
            // Document URLs
            documents: {
                pan_document: employee.pan_document ? `/api/employees/${employee.user_id}/documents/pan_document` : null,
                aadhaar_document: employee.aadhaar_document ? `/api/employees/${employee.user_id}/documents/aadhaar_document` : null,
                education_certificates: employee.education_certificates ? `/api/employees/${employee.user_id}/documents/education_certificates` : null,
                relieving_letter: employee.relieving_letter ? `/api/employees/${employee.user_id}/documents/relieving_letter` : null,
                passport_photo: employee.passport_photo ? `/api/employees/${employee.user_id}/documents/passport_photo` : null
            }
        };

        res.json({ success: true, employee: transformedEmployee });

    } catch (error) {
        console.error('Get employee by user ID error:', error);
        res.status(500).json({ success: false, error: 'Error fetching employee' });
    }
};

/**
 * Create new employee profile for an existing user
 * POST /api/employees
 * 
 * NOTE: Users should be created first via /api/users endpoint.
 * This endpoint only creates employee profiles for existing users.
 * Employee records are usually auto-created when a user is created.
 */
const createEmployee = async (req, res) => {
    try {
        const {
            user_id, // REQUIRED: Must provide an existing user_id
            employee_code,
            first_name,
            last_name,
            email,
            phone,
            emergency_contact,
            date_of_birth,
            gender,
            blood_group,
            marital_status,
            father_name,
            education_qualification,
            current_address,
            permanent_address,
            city,
            state,
            country = 'India',
            postal_code,
            aadhaar_number,
            pan_number,
            uan_number,
            esi_number,
            bank_name,
            bank_account_number,
            bank_ifsc_code,
            department_id,
            position,
            date_of_joining,
            employment_type,
            salary,
            biometric_id
        } = req.body;

        // Validation: user_id is REQUIRED
        if (!user_id) {
            return res.status(400).json({
                success: false,
                error: 'user_id is required. Users must be created first via /api/users endpoint.'
            });
        }

        // Validation: Check if user exists
        const existingUser = await prisma.users.findUnique({
            where: { id: parseInt(user_id) }
        });

        if (!existingUser) {
            return res.status(404).json({
                success: false,
                error: `User with id ${user_id} not found. Please create the user first via /api/users endpoint.`
            });
        }

        // Check if employee already exists for this user
        const existingEmployee = await prisma.employees.findUnique({
            where: { user_id: parseInt(user_id) }
        });

        if (existingEmployee) {
            return res.status(400).json({
                success: false,
                error: `Employee profile already exists for user ${user_id}. Use PUT /api/employees/:id to update.`
            });
        }

        // Validation: Required fields
        if (!employee_code || !first_name || !last_name || !email) {
            return res.status(400).json({ success: false, error: 'Required fields: employee_code, first_name, last_name, email' });
        }

        // Validate age (18+)
        if (date_of_birth && !validateAge(date_of_birth)) {
            return res.status(400).json({ success: false, error: 'Employee must be at least 18 years old' });
        }

        // Check if employee code already exists
        const existingCode = await prisma.employees.findUnique({
            where: { employee_code }
        });

        if (existingCode) {
            return res.status(400).json({ success: false, error: 'Employee code already exists' });
        }

        // Check if email already exists in employees table
        const existingEmail = await prisma.employees.findUnique({
            where: { email }
        });

        if (existingEmail) {
            return res.status(400).json({ success: false, error: 'Employee with this email already exists' });
        }

        // Verify email matches user email (optional validation)
        if (email !== existingUser.email) {
            console.warn(`Warning: Employee email (${email}) does not match user email (${existingUser.email})`);
        }

        const fullName = `${first_name} ${last_name}`;

        // Create employee profile for existing user
        const newEmployee = await prisma.employees.create({
            data: {
                user_id: parseInt(user_id),
                employee_code,
                first_name,
                last_name,
                full_name: fullName,
                email,
                phone,
                emergency_contact,
                date_of_birth: date_of_birth ? new Date(date_of_birth) : null,
                gender,
                blood_group,
                marital_status,
                father_name,
                education_qualification,
                current_address,
                permanent_address,
                city,
                state,
                country,
                postal_code,
                aadhaar_number,
                pan_number,
                uan_number,
                esi_number,
                bank_name,
                bank_account_number,
                bank_ifsc_code,
                department_id: department_id ? parseInt(department_id) : null,
                position,
                date_of_joining: date_of_joining ? new Date(date_of_joining) : null,
                employment_type,
                salary: salary ? parseFloat(salary) : null,
                biometric_id: biometric_id ? parseInt(biometric_id) : null,
                is_active: existingUser.is_active, // Inherit user's active status
                profile_completed: false
            },
            include: {
                users: {
                    select: { id: true, email: true, role: true, is_active: true }
                },
                departments: {
                    select: { id: true, name: true }
                }
            }
        });

        res.status(201).json({
            success: true,
            message: 'Employee profile created successfully',
            employee: newEmployee
        });

    } catch (error) {
        console.error('Create employee error:', error);

        // Handle Prisma unique constraint errors
        if (error.code === 'P2002') {
            const field = error.meta?.target?.[0] || 'field';
            return res.status(400).json({
                success: false,
                error: `Employee with this ${field} already exists`
            });
        }

        res.status(500).json({ success: false, error: 'Error creating employee: ' + error.message });
    }
};

/**
 * Validate field lengths based on schema constraints
 */
const validateFieldLengths = (updates) => {
    const fieldLengths = {
        first_name: 100,
        last_name: 100,
        full_name: 255,
        email: 255,
        phone: 20,
        emergency_contact: 20,
        gender: 20,
        blood_group: 10,
        marital_status: 20,
        father_name: 100,
        education_qualification: 255,
        city: 100,
        state: 100,
        country: 100,
        postal_code: 20,
        aadhaar_number: 20,
        pan_number: 20,
        uan_number: 20,
        esi_number: 20,
        bank_name: 100,
        bank_account_number: 30,
        bank_ifsc_code: 20
    };

    const errors = [];

    for (const [field, maxLength] of Object.entries(fieldLengths)) {
        if (updates[field] !== undefined && updates[field] !== null) {
            const value = String(updates[field]);
            if (value.length > maxLength) {
                errors.push({
                    field,
                    message: `${field} exceeds maximum length of ${maxLength} characters (provided: ${value.length})`
                });
            }
        }
    }

    return errors;
};

/**
 * Validate age is at least 18 years
 */
const validateAge = (dob) => {
    if (!dob) return true;
    const birthDate = new Date(dob);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--;
    }
    return age >= 18;
};

/**
 * Update employee profile
 * PUT /api/employees/:id
 */
const updateEmployee = async (req, res) => {
    try {
        const { id } = req.params;
        const updates = { ...req.body };

        // Fetch existing employee for merging and validation
        const existing = await prisma.employees.findUnique({
            where: { id: parseInt(id) }
        });

        if (!existing) {
            return res.status(404).json({ success: false, error: 'Employee not found' });
        }

        // Remove fields that shouldn't be updated directly
        delete updates.id;
        delete updates.created_at;
        delete updates.employee_code; // Code should not be changed

        // Document fields are managed by documentController
        delete updates.pan_document;
        delete updates.aadhaar_document;
        delete updates.education_certificates;
        delete updates.relieving_letter;
        delete updates.passport_photo;

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ success: false, error: 'No fields to update' });
        }

        // Handle special field types - convert only if provided and not empty
        // Handle relation fields and special types
        if (updates.department_id !== undefined) {
            if (updates.department_id && updates.department_id !== '') {
                updates.departments = { connect: { id: parseInt(updates.department_id) } };
            } else {
                updates.departments = { disconnect: true };
            }
            delete updates.department_id;
        }

        if (updates.user_id !== undefined) {
            if (updates.user_id && updates.user_id !== '') {
                const targetUserId = parseInt(updates.user_id);
                // Merge with existing users update if present (from role update)
                if (updates.users && updates.users.update) {
                    updates.users = {
                        connect: { id: targetUserId },
                        update: updates.users.update
                    };
                } else {
                    updates.users = { connect: { id: targetUserId } };
                }
            } else {
                updates.users = { disconnect: true };
            }
            delete updates.user_id;
        }

        if (updates.date_of_birth !== undefined) {
            if (updates.date_of_birth && updates.date_of_birth !== '') {
                if (!validateAge(updates.date_of_birth)) {
                    return res.status(400).json({ success: false, error: 'Employee must be at least 18 years old' });
                }
                updates.date_of_birth = new Date(updates.date_of_birth);
            } else {
                updates.date_of_birth = null;
            }
        }
        if (updates.date_of_joining !== undefined) {
            updates.date_of_joining = (updates.date_of_joining && updates.date_of_joining !== '') ? new Date(updates.date_of_joining) : null;
        }
        if (updates.salary !== undefined) {
            updates.salary = (updates.salary && updates.salary !== '') ? parseFloat(updates.salary) : null;
        }
        if (updates.biometric_id !== undefined) {
            updates.biometric_id = (updates.biometric_id && updates.biometric_id !== '') ? parseInt(updates.biometric_id) : null;
        }

        // Update full_name if first_name or last_name changed
        if (updates.first_name || updates.last_name) {
            if (existing) {
                const firstName = updates.first_name || existing.first_name;
                const lastName = updates.last_name || existing.last_name;
                updates.full_name = `${firstName} ${lastName}`;

                // Validate full_name length
                if (updates.full_name.length > 255) {
                    return res.status(400).json({
                        success: false,
                        error: 'Full name (first_name + last_name) exceeds maximum length of 255 characters',
                        details: {
                            full_name_length: updates.full_name.length,
                            first_name_length: firstName.length,
                            last_name_length: lastName.length
                        }
                    });
                }
            }
        }

        // Validate field lengths before update
        const validationErrors = validateFieldLengths(updates);
        if (validationErrors.length > 0) {
            return res.status(400).json({
                success: false,
                error: 'Field length validation failed',
                errors: validationErrors
            });
        }

        // Check if profile is complete by merging with existing data
        const mergedData = { ...existing, ...updates };
        updates.profile_completed = checkProfileComplete(mergedData);
        updates.updated_at = new Date();

        try {
            const updatedEmployee = await prisma.employees.update({
                where: { id: parseInt(id) },
                data: updates,
                include: {
                    departments: { select: { name: true } },
                    users: { select: { email: true, role: true } }
                }
            });

            res.json({
                success: true,
                message: 'Employee updated successfully',
                employee: updatedEmployee
            });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ success: false, error: 'Employee not found' });
            }
            if (e.code === 'P2000') {
                return res.status(400).json({
                    success: false,
                    error: 'One or more field values exceed the maximum allowed length',
                    details: e.meta || {},
                    message: 'Please check that all text fields are within their character limits'
                });
            }
            if (e.code === 'P2002') {
                return res.status(400).json({
                    success: false,
                    error: 'A record with this value already exists',
                    field: e.meta?.target?.[0] || 'unknown'
                });
            }
            throw e;
        }

    } catch (error) {
        console.error('Update employee error:', error);

        // Provide more detailed error information
        if (error.code === 'P2000') {
            return res.status(400).json({
                success: false,
                error: 'One or more field values exceed the maximum allowed length',
                details: error.meta || {},
                message: 'Please check that all text fields are within their character limits'
            });
        }

        res.status(500).json({
            success: false,
            error: 'Error updating employee',
            details: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
};

/**
 * Check if employee profile is complete
 */
const checkProfileComplete = (employee) => {
    const requiredFields = [
        'first_name',
        'last_name',
        'email',
        'phone',
        'date_of_birth',
        'current_address',
        'aadhaar_number',
        'pan_number',
        'bank_name',
        'bank_account_number',
        'bank_ifsc_code'
    ];

    return requiredFields.every(field =>
        employee[field] !== null &&
        employee[field] !== undefined &&
        employee[field] !== ''
    );
};

/**
 * Update employee profile by User ID (for self-update)
 * PUT /api/employees/user/:userId/profile
 */
const updateEmployeeProfile = async (req, res) => {
    try {
        const { userId } = req.params;
        const updates = { ...req.body };

        // Find employee by user_id
        const employee = await prisma.employees.findUnique({
            where: { user_id: parseInt(userId) }
        });

        if (!employee) {
            return res.status(404).json({ success: false, error: 'Employee not found' });
        }

        // Remove sensitive/admin-only fields
        delete updates.id;
        delete updates.user_id;
        delete updates.employee_code;
        delete updates.created_at;
        delete updates.salary;
        delete updates.department_id;
        delete updates.position;
        delete updates.employment_type;
        delete updates.is_active;
        delete updates.biometric_id;
        delete updates.date_of_joining;
        delete updates.team_id;
        delete updates.reporting_manager_id;

        // Document fields are managed by documentController
        delete updates.pan_document;
        delete updates.aadhaar_document;
        delete updates.education_certificates;
        delete updates.relieving_letter;
        delete updates.passport_photo;

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ success: false, error: 'No fields to update' });
        }

        // Handle date fields
        if (updates.date_of_birth !== undefined) {
            if (updates.date_of_birth && updates.date_of_birth !== '') {
                if (!validateAge(updates.date_of_birth)) {
                    return res.status(400).json({ success: false, error: 'Employee must be at least 18 years old' });
                }
                updates.date_of_birth = new Date(updates.date_of_birth);
            } else {
                updates.date_of_birth = null;
            }
        }

        // Update full_name if first_name or last_name changed
        if (updates.first_name || updates.last_name) {
            const firstName = updates.first_name || employee.first_name;
            const lastName = updates.last_name || employee.last_name;
            updates.full_name = `${firstName} ${lastName}`;

            // Validate full_name length
            if (updates.full_name.length > 255) {
                return res.status(400).json({
                    success: false,
                    error: 'Full name (first_name + last_name) exceeds maximum length of 255 characters',
                    details: {
                        full_name_length: updates.full_name.length,
                        first_name_length: firstName.length,
                        last_name_length: lastName.length
                    }
                });
            }
        }

        // Validate field lengths before update
        const validationErrors = validateFieldLengths(updates);
        if (validationErrors.length > 0) {
            return res.status(400).json({
                success: false,
                error: 'Field length validation failed',
                errors: validationErrors
            });
        }

        // Merge with existing data to check completion
        const mergedData = { ...employee, ...updates };
        updates.profile_completed = checkProfileComplete(mergedData);
        updates.updated_at = new Date();

        const updatedEmployee = await prisma.employees.update({
            where: { id: employee.id },
            data: updates
        });

        res.json({
            success: true,
            message: 'Profile updated successfully',
            employee: updatedEmployee
        });

    } catch (error) {
        console.error('Update profile error:', error);

        // Provide more detailed error information
        if (error.code === 'P2000') {
            // Prisma value too long error
            return res.status(400).json({
                success: false,
                error: 'One or more field values exceed the maximum allowed length',
                details: error.meta || {},
                message: 'Please check that all text fields are within their character limits'
            });
        }

        if (error.code === 'P2002') {
            // Unique constraint violation
            return res.status(400).json({
                success: false,
                error: 'A record with this value already exists',
                field: error.meta?.target?.[0] || 'unknown'
            });
        }

        res.status(500).json({
            success: false,
            error: 'Error updating profile',
            details: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
};

/**
 * Delete/Deactivate employee
 * DELETE /api/employees/:id
 */
const deleteEmployee = async (req, res) => {
    try {
        const { id } = req.params;
        const { permanent = false } = req.query;

        try {
            if (permanent === 'true') {
                // Permanent deletion
                await prisma.employees.delete({
                    where: { id: parseInt(id) }
                });
                res.json({ success: true, message: 'Employee deleted permanently' });
            } else {
                // Soft delete (deactivate)
                await prisma.employees.update({
                    where: { id: parseInt(id) },
                    data: {
                        is_active: false,
                        updated_at: new Date()
                    }
                });
                res.json({ success: true, message: 'Employee deactivated successfully' });
            }
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ success: false, error: 'Employee not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Delete employee error:', error);
        res.status(500).json({ success: false, error: 'Error deleting employee' });
    }
};

/**
 * Get employee statistics
 * GET /api/employees/stats
 */
const getEmployeeStats = async (req, res) => {
    try {
        const [
            total,
            active,
            inactive,
            profileComplete,
            profileIncomplete,
            fullTime,
            partTime,
            contract,
            intern
        ] = await Promise.all([
            prisma.employees.count(),
            prisma.employees.count({ where: { is_active: true } }),
            prisma.employees.count({ where: { is_active: false } }),
            prisma.employees.count({ where: { profile_completed: true } }),
            prisma.employees.count({ where: { profile_completed: false } }),
            prisma.employees.count({ where: { employment_type: 'Full-time' } }),
            prisma.employees.count({ where: { employment_type: 'Part-time' } }),
            prisma.employees.count({ where: { employment_type: 'Contract' } }),
            prisma.employees.count({ where: { employment_type: 'Intern' } })
        ]);

        res.json({
            success: true,
            stats: {
                total_employees: total,
                active_employees: active,
                inactive_employees: inactive,
                profile_complete: profileComplete,
                profile_incomplete: profileIncomplete,
                employment_types: {
                    full_time: fullTime,
                    part_time: partTime,
                    contract,
                    intern
                }
            }
        });

    } catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({ success: false, error: 'Error fetching statistics' });
    }
};

module.exports = {
    getAllEmployees,
    getEmployeeById,
    getEmployeeByUserId,
    createEmployee,
    updateEmployee,
    updateEmployeeProfile,
    deleteEmployee,
    getEmployeeStats
};
