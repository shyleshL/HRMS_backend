const prisma = require('../config/prisma');
const leaveBalanceService = require('../services/leaveBalanceService');
const emailService = require('../services/emailService');

/**
 * Format date to DD-MM-YYYY format
 */
const formatDate = (date) => {
    if (!date) return 'N/A';
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
};

/**
 * Get manager/approver name from user ID
 */
const getApproverName = async (userId) => {
    try {
        const user = await prisma.users.findUnique({
            where: { id: userId },
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true
                    }
                }
            }
        });

        if (user && user.employees && user.employees[0]) {
            return `${user.employees[0].first_name} ${user.employees[0].last_name}`;
        }
        return user?.email || 'Manager';
    } catch (error) {
        console.error('Error getting approver name:', error);
        return 'Manager';
    }
};

/**
 * Get all leaves with filters
 */
const getAllLeaves = async (req, res) => {
    try {
        const {
            employee_id,
            status,
            leave_type,
            start_date,
            end_date
        } = req.query;

        const where = {};

        // Filter by employee (for employee role)
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp) {
                where.employee_id = emp.id;
            }
        } else if (employee_id) {
            where.employee_id = parseInt(employee_id);
        }

        if (status) where.status = status.toUpperCase();
        if (leave_type) where.leave_type = leave_type;

        if (start_date) {
            where.start_date = { gte: new Date(start_date) };
        }
        if (end_date) {
            where.end_date = { lte: new Date(end_date) };
        }

        const leaves = await prisma.leaves.findMany({
            where,
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        employee_code: true,
                        email: true,
                        departments: {
                            select: { name: true }
                        }
                    }
                },
                applied_to_user: {
                    select: {
                        id: true,
                        email: true,
                        role: true
                    }
                },
                manager_approver: {
                    select: {
                        id: true,
                        email: true
                    }
                }
            },
            orderBy: { created_at: 'desc' }
        });

        // Transform data
        const transformedLeaves = leaves.map(leave => ({
            id: leave.id,
            employee_id: leave.employee_id,
            employee_name: leave.employees ? `${leave.employees.first_name} ${leave.employees.last_name}` : null,
            employee_code: leave.employees?.employee_code,
            employee_email: leave.employees?.email,
            department_name: leave.employees?.departments?.name,
            leave_type: leave.leave_type,
            start_date: leave.start_date,
            end_date: leave.end_date,
            total_days: parseFloat(leave.total_days),
            is_half_day: leave.is_half_day || false,
            half_day_type: leave.half_day_type,
            reason: leave.reason,
            status: leave.status,
            applied_to: leave.applied_to,
            applied_to_email: leave.applied_to_user?.email,
            applied_to_role: leave.applied_to_user?.role,
            approval_level: leave.approval_level,
            manager_approved_by: leave.manager_approved_by,
            manager_approved_at: leave.manager_approved_at,
            manager_approver_email: leave.manager_approver?.email,
            rejected_by: leave.rejected_by,
            rejected_at: leave.rejected_at,
            rejection_reason: leave.rejection_reason,
            created_at: leave.created_at,
            updated_at: leave.updated_at
        }));

        res.json({
            success: true,
            count: transformedLeaves.length,
            leaves: transformedLeaves
        });

    } catch (error) {
        console.error('Get leaves error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching leaves'
        });
    }
};

/**
 * Get leave by ID
 */
const getLeaveById = async (req, res) => {
    try {
        const { id } = req.params;

        const leave = await prisma.leaves.findUnique({
            where: { id: parseInt(id) },
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        employee_code: true,
                        email: true,
                        departments: {
                            select: { name: true }
                        }
                    }
                },
                applied_to_user: {
                    select: {
                        id: true,
                        email: true,
                        role: true
                    }
                },
                manager_approver: {
                    select: {
                        id: true,
                        email: true
                    }
                }
            }
        });

        if (!leave) {
            return res.status(404).json({
                success: false,
                error: 'Leave not found'
            });
        }

        // Employees can only see their own leaves
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp && leave.employee_id !== emp.id) {
                return res.status(403).json({
                    success: false,
                    error: 'Access denied'
                });
            }
        }

        const transformedLeave = {
            id: leave.id,
            employee_id: leave.employee_id,
            employee_name: leave.employees ? `${leave.employees.first_name} ${leave.employees.last_name}` : null,
            employee_code: leave.employees?.employee_code,
            employee_email: leave.employees?.email,
            department_name: leave.employees?.departments?.name,
            leave_type: leave.leave_type,
            start_date: leave.start_date,
            end_date: leave.end_date,
            total_days: parseFloat(leave.total_days),
            is_half_day: leave.is_half_day || false,
            half_day_type: leave.half_day_type,
            reason: leave.reason,
            status: leave.status,
            applied_to: leave.applied_to,
            applied_to_email: leave.applied_to_user?.email,
            applied_to_role: leave.applied_to_user?.role,
            approval_level: leave.approval_level,
            manager_approved_by: leave.manager_approved_by,
            manager_approved_at: leave.manager_approved_at,
            manager_approver_email: leave.manager_approver?.email,
            rejected_by: leave.rejected_by,
            rejected_at: leave.rejected_at,
            rejection_reason: leave.rejection_reason,
            created_at: leave.created_at,
            updated_at: leave.updated_at
        };

        res.json({
            success: true,
            leave: transformedLeave
        });

    } catch (error) {
        console.error('Get leave error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching leave'
        });
    }
};

/**
 * Get pending leave requests for Manager
 */
const getPendingLeaves = async (req, res) => {
    try {
        const where = {
            status: 'PENDING'
        };

        // Manager sees requests that need manager approval OR were processed by them
        if (req.user.role === 'manager') {
            // Remove approval_level filter to see all history
            // where.approval_level = 'manager_pending';

            // Manager sees requests assigned to them
            where.applied_to = req.user.id;

            // Remove PENDING status filter for managers so they can see history
            // We want to see everything assigned to this manager
            delete where.status;
        }
        // Admin sees all pending
        else if (req.user.role === 'admin') {
            // No additional filter
        }
        // Employees see their own pending
        else if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp) {
                where.employee_id = emp.id;
            } else {
                return res.json({
                    success: true,
                    count: 0,
                    leaves: []
                });
            }
        }

        const leaves = await prisma.leaves.findMany({
            where,
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        employee_code: true,
                        email: true,
                        departments: {
                            select: { name: true }
                        }
                    }
                },
                applied_to_user: {
                    select: {
                        id: true,
                        email: true,
                        role: true
                    }
                }
            },
            orderBy: { created_at: 'desc' }
        });

        const transformedLeaves = leaves.map(leave => ({
            id: leave.id,
            employee_id: leave.employee_id,
            employee_name: leave.employees ? `${leave.employees.first_name} ${leave.employees.last_name}` : null,
            employee_code: leave.employees?.employee_code,
            employee_email: leave.employees?.email,
            department_name: leave.employees?.departments?.name,
            leave_type: leave.leave_type,
            start_date: leave.start_date,
            end_date: leave.end_date,
            total_days: parseFloat(leave.total_days),
            is_half_day: leave.is_half_day || false,
            half_day_type: leave.half_day_type,
            reason: leave.reason,
            status: leave.status,
            approval_level: leave.approval_level,
            applied_to_email: leave.applied_to_user?.email,
            applied_to_role: leave.applied_to_user?.role,
            created_at: leave.created_at
        }));

        res.json({
            success: true,
            count: transformedLeaves.length,
            leaves: transformedLeaves
        });

    } catch (error) {
        console.error('Get pending leaves error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching pending leaves'
        });
    }
};

/**
 * Get employee's own leave balances (filtered by gender eligibility)
 */
const getMyLeaveBalances = async (req, res) => {
    try {
        const { year } = req.query;
        const currentYear = year ? parseInt(year) : new Date().getFullYear();

        // Get employee
        const emp = await prisma.employees.findFirst({
            where: { user_id: req.user.id },
            select: { id: true, gender: true }
        });

        if (!emp) {
            return res.status(404).json({
                success: false,
                error: 'Employee profile not found'
            });
        }

        const balances = await leaveBalanceService.getEmployeeBalances(emp.id, currentYear);

        // Filter balances based on gender eligibility
        const resolvedBalances = await Promise.all(
            balances.map(async (balance) => {
                const policy = await prisma.leave_policies.findUnique({
                    where: { leave_type: balance.leave_type },
                    select: { policy_config: true }
                });

                if (!policy) return null;

                const config = policy.policy_config;
                if (config.eligibility && config.eligibility.gender_restriction) {
                    const genderRestriction = config.eligibility.gender_restriction.toLowerCase();
                    const employeeGender = emp.gender ? emp.gender.toLowerCase() : null;

                    if (genderRestriction === 'female' && employeeGender !== 'female') {
                        return null; // Male employee, female-only leave
                    }
                    if (genderRestriction === 'male' && employeeGender !== 'male') {
                        return null; // Female employee, male-only leave
                    }
                }
                return balance;
            })
        );

        const finalBalances = resolvedBalances.filter(b => b !== null);

        res.json({
            success: true,
            year: currentYear,
            balances: finalBalances
        });

    } catch (error) {
        console.error('Get leave balances error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching leave balances'
        });
    }
};

/**
 * Get employee's manager email from teams table
 */
const getMyManagerEmail = async (req, res) => {
    try {
        // Get employee
        const emp = await prisma.employees.findFirst({
            where: { user_id: req.user.id },
            select: { id: true, team_id: true }
        });

        if (!emp) {
            return res.status(404).json({
                success: false,
                error: 'Employee profile not found'
            });
        }

        if (!emp.team_id) {
            return res.status(404).json({
                success: false,
                error: 'Employee is not assigned to any team'
            });
        }

        // Get team with manager details
        const team = await prisma.teams.findUnique({
            where: { id: emp.team_id },
            include: {
                manager: {
                    select: {
                        id: true,
                        email: true,
                        role: true,
                        employees: {
                            select: {
                                first_name: true,
                                last_name: true,
                                employee_code: true
                            }
                        }
                    }
                }
            }
        });

        if (!team || !team.manager) {
            return res.status(404).json({
                success: false,
                error: 'Manager not found for this team'
            });
        }

        res.json({
            success: true,
            manager: {
                id: team.manager.id,
                email: team.manager.email,
                role: team.manager.role,
                name: team.manager.employees && team.manager.employees[0]
                    ? `${team.manager.employees[0].first_name} ${team.manager.employees[0].last_name}`
                    : team.manager.email,
                employee_code: team.manager.employees?.[0]?.employee_code
            }
        });

    } catch (error) {
        console.error('Get manager email error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching manager email'
        });
    }
};

/**
 * Get all HR and Manager role users' emails for CC
 */
const getHRAndManagerEmails = async (req, res) => {
    try {
        // Get all users with manager or hr role
        const users = await prisma.users.findMany({
            where: {
                role: {
                    in: ['manager', 'hr']
                },
                is_active: true
            },
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        employee_code: true
                    }
                }
            },
            orderBy: [
                { role: 'asc' },
                { email: 'asc' }
            ]
        });

        const hrEmails = [];
        const managerEmails = [];

        users.forEach(user => {
            const userData = {
                id: user.id,
                email: user.email,
                role: user.role,
                name: user.employees && user.employees[0]
                    ? `${user.employees[0].first_name} ${user.employees[0].last_name}`
                    : user.email,
                employee_code: user.employees?.[0]?.employee_code
            };

            if (user.role === 'hr') {
                hrEmails.push(userData);
            } else if (user.role === 'manager') {
                managerEmails.push(userData);
            }
        });

        res.json({
            success: true,
            hr_emails: hrEmails,
            manager_emails: managerEmails,
            count: {
                hr: hrEmails.length,
                manager: managerEmails.length,
                total: users.length
            }
        });

    } catch (error) {
        console.error('Get HR and Manager emails error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching HR and Manager emails'
        });
    }
};

/**
 * Get available approvers (Managers only now)
 */
const getAvailableApprovers = async (req, res) => {
    try {
        // Get all users with manager role only
        const approvers = await prisma.users.findMany({
            where: {
                role: 'manager',
                is_active: true
            },
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        employee_code: true
                    }
                }
            },
            orderBy: { email: 'asc' }
        });

        const transformedApprovers = approvers.map(user => ({
            id: user.id,
            email: user.email,
            role: user.role,
            name: user.employees && user.employees[0]
                ? `${user.employees[0].first_name} ${user.employees[0].last_name}`
                : user.email,
            employee_code: user.employees?.[0]?.employee_code
        }));

        res.json({
            success: true,
            count: transformedApprovers.length,
            approvers: transformedApprovers
        });

    } catch (error) {
        console.error('Get approvers error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching approvers'
        });
    }
};

/**
 * Get available leave types for employee (filtered by gender)
 */
const getAvailableLeaveTypes = async (req, res) => {
    try {
        // Get employee
        const emp = await prisma.employees.findFirst({
            where: { user_id: req.user.id },
            select: { id: true, gender: true, date_of_joining: true }
        });

        if (!emp) {
            return res.status(404).json({
                success: false,
                error: 'Employee profile not found'
            });
        }

        // Get all active leave policies
        const policies = await prisma.leave_policies.findMany({
            where: { is_active: true },
            orderBy: { display_name: 'asc' }
        });

        const employeeGender = emp.gender ? emp.gender.toLowerCase() : null;
        const availableTypes = [];

        for (const policy of policies) {
            const config = policy.policy_config;

            // Check gender eligibility
            if (config.eligibility && config.eligibility.gender_restriction) {
                const genderRestriction = config.eligibility.gender_restriction.toLowerCase();

                if (genderRestriction === 'female' && employeeGender !== 'female') {
                    continue; // Skip female-only leaves for male employees
                }
                if (genderRestriction === 'male' && employeeGender !== 'male') {
                    continue; // Skip male-only leaves for female employees
                }
            }

            // Get balance for this leave type
            const currentYear = new Date().getFullYear();
            const balance = await leaveBalanceService.getOrCreateBalance(
                emp.id,
                policy.leave_type,
                currentYear
            );

            // Get upcoming leave (first matching pending or approved leave in future)
            const upcomingLeave = await prisma.leaves.findFirst({
                where: {
                    employee_id: emp.id,
                    leave_type: policy.leave_type,
                    start_date: { gt: new Date() },
                    status: { in: ['PENDING', 'APPROVED'] }
                },
                orderBy: { start_date: 'asc' },
                select: { start_date: true }
            });

            availableTypes.push({
                leave_type: policy.leave_type,
                display_name: policy.display_name,
                description: policy.description,
                category: policy.category,
                available_balance: parseFloat(balance.available),
                allocated: parseFloat(balance.allocated),
                used: parseFloat(balance.used),
                pending: parseFloat(balance.pending),
                policy_config: config,
                upcoming_leave: upcomingLeave ? upcomingLeave.start_date : null
            });
        }

        res.json({
            success: true,
            count: availableTypes.length,
            leave_types: availableTypes
        });

    } catch (error) {
        console.error('Get available leave types error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching available leave types'
        });
    }
};

/**
 * Create leave request
 */
const createLeave = async (req, res) => {
    try {
        const {
            leave_type,
            start_date,
            end_date,
            reason,
            applied_to,  // User ID of Manager
            cc_emails = [],  // Array of user IDs to CC in email
            is_half_day = false,  // Boolean: true for half-day leave
            half_day_type = null  // 'FIRST_HALF' or 'SECOND_HALF'
        } = req.body;

        // Validation
        if (!leave_type || !start_date || !end_date || !applied_to) {
            return res.status(400).json({
                success: false,
                error: 'Leave type, start date, end date, and applied_to are required'
            });
        }

        // Validate half-day fields
        if (is_half_day) {
            if (!half_day_type || !['FIRST_HALF', 'SECOND_HALF'].includes(half_day_type)) {
                return res.status(400).json({
                    success: false,
                    error: 'half_day_type must be either FIRST_HALF or SECOND_HALF for half-day leave'
                });
            }
        }

        // Get employee
        const emp = await prisma.employees.findFirst({
            where: { user_id: req.user.id },
            select: { id: true, gender: true }
        });

        if (!emp) {
            return res.status(400).json({
                success: false,
                error: 'Employee profile not found'
            });
        }

        // Check gender eligibility for this leave type
        const policy = await prisma.leave_policies.findUnique({
            where: { leave_type: leave_type.toUpperCase() },
            select: { policy_config: true, is_active: true, display_name: true }
        });

        if (!policy || !policy.is_active) {
            return res.status(400).json({
                success: false,
                error: 'Invalid or inactive leave type'
            });
        }

        const config = policy.policy_config;

        // Check gender eligibility
        if (config.eligibility && config.eligibility.gender_restriction) {
            const genderRestriction = config.eligibility.gender_restriction.toLowerCase();
            const employeeGender = emp.gender ? emp.gender.toLowerCase() : null;

            if (genderRestriction === 'female' && employeeGender !== 'female') {
                return res.status(403).json({
                    success: false,
                    error: `${policy.display_name} is only available for female employees`
                });
            }
            if (genderRestriction === 'male' && employeeGender !== 'male') {
                return res.status(403).json({
                    success: false,
                    error: `${policy.display_name} is only available for male employees`
                });
            }
        }

        // Check for Marriage Leave (one-time only)
        if ((leave_type.toUpperCase() === 'ML' || leave_type.toUpperCase() === 'MARRIAGE')) {
            const existingMarriageLeaves = await prisma.leaves.findMany({
                where: {
                    employee_id: emp.id,
                    leave_type: { in: ['ML', 'MARRIAGE'] },
                    status: 'APPROVED'
                }
            });

            if (existingMarriageLeaves.length > 0) {
                return res.status(403).json({
                    success: false,
                    error: 'Marriage leave can only be taken once'
                });
            }
        }

        // Check for Sabbatical Leave (years of service requirement)
        if ((leave_type.toUpperCase() === 'SAB' || leave_type.toUpperCase() === 'SABBATICAL')) {
            const minYears = config.min_years_required || 0;

            if (minYears > 0) {
                const employee = await prisma.employees.findUnique({
                    where: { id: emp.id },
                    select: { date_of_joining: true }
                });

                if (employee && employee.date_of_joining) {
                    const joiningDate = new Date(employee.date_of_joining);
                    const currentDate = new Date();
                    const yearsOfService = (currentDate - joiningDate) / (1000 * 60 * 60 * 24 * 365);

                    if (yearsOfService < minYears) {
                        return res.status(403).json({
                            success: false,
                            error: `Sabbatical leave requires minimum ${minYears} years of service. Your service: ${Math.floor(yearsOfService * 10) / 10} years`
                        });
                    }
                }
            }
        }

        // Calculate total days
        const start = new Date(start_date);
        const end = new Date(end_date);

        // Validate dates
        if (leave_type.toUpperCase() === 'SL') {
            // Validate no future dates for Sick Leave
            // Use local date string comparison to avoid UTC/Timezone issues
            const now = new Date();
            const todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

            // start_date comes as YYYY-MM-DD string or Date object. Ensure it's YYYY-MM-DD string.
            let startStr = start_date;
            if (typeof start_date !== 'string') {
                // If it's date object or complex, format it safely from the 'start' date object derived earlier
                startStr = start.getFullYear() + '-' + String(start.getMonth() + 1).padStart(2, '0') + '-' + String(start.getDate()).padStart(2, '0');
            } else {
                // If it is a string "YYYY-MM-DD", assume it is the intended date
                // But just in case it's ISO with time, split it.
                startStr = start_date.split('T')[0];
            }

            if (startStr > todayStr) {
                return res.status(400).json({
                    success: false,
                    error: 'Sick Leave cannot be applied in advance (only today or past dates).'
                });
            }
        }

        if (is_half_day) {
            // For half-day leave, start_date and end_date must be the same
            if (start.toDateString() !== end.toDateString()) {
                return res.status(400).json({
                    success: false,
                    error: 'For half-day leave, start date and end date must be the same'
                });
            }
            var totalDays = 0.5;
        } else {
            // For full-day leave, calculate normally
            var totalDays = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
            if (totalDays <= 0) {
                return res.status(400).json({
                    success: false,
                    error: 'End date must be after or equal to start date'
                });
            }
        }

        // Check for overlapping leave for the same employee
        // We exclude 'REJECTED' status. 'CANCELLED' or 'WITHDRAWN' leaves (if any) should likely be excluded too,
        // but typically 'Withdraw' deletes the record or sets status to something indicating non-active.
        // Assuming 'REJECTED' is the only non-active status persisted besides deleted records.
        const overlappingLeave = await prisma.leaves.findFirst({
            where: {
                employee_id: emp.id,
                status: {
                    notIn: ['CANCELLED', 'WITHDRAWN']
                },
                AND: [
                    { start_date: { lte: end } },
                    { end_date: { gte: start } }
                ]
            }
        });

        if (overlappingLeave) {
            return res.status(400).json({
                success: false,
                error: 'You already have a leave request for this period (Pending or Approved). Please withdraw it before applying again.'
            });
        }

        // Validate applied_to user exists and is manager
        const approver = await prisma.users.findUnique({
            where: { id: parseInt(applied_to) },
            select: { id: true, email: true, role: true, is_active: true }
        });

        if (!approver || !approver.is_active) {
            return res.status(400).json({
                success: false,
                error: 'Invalid approver selected'
            });
        }

        if (approver.role !== 'manager') {
            return res.status(400).json({
                success: false,
                error: 'Approver must be a Manager'
            });
        }

        // Only Manager approval is required
        const approvalLevel = 'manager_pending';

        // Check balance availability (optional check, won't block application)
        const year = new Date(start_date).getFullYear();
        const balanceCheck = await leaveBalanceService.checkBalanceAvailability(
            emp.id,
            leave_type,
            totalDays,
            year
        );

        // Create leave request
        const newLeave = await prisma.leaves.create({
            data: {
                employee_id: emp.id,
                leave_type: leave_type.toUpperCase(),
                start_date: start,
                end_date: end,
                total_days: totalDays,
                is_half_day: is_half_day || false,
                half_day_type: is_half_day ? half_day_type : null,
                reason,
                status: 'PENDING',
                applied_to: parseInt(applied_to),
                approval_level: approvalLevel
            },
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        email: true
                    }
                },
                applied_to_user: {
                    select: {
                        email: true,
                        role: true
                    }
                }
            }
        });

        // Update balance (add to pending)
        await leaveBalanceService.updateBalanceOnApply(
            emp.id,
            leave_type.toUpperCase(),
            totalDays,
            year
        );

        // Send email notifications to all selected people
        try {
            // Collect all email addresses
            const emailRecipients = [approver.email];

            // Get CC email addresses if provided
            if (cc_emails && Array.isArray(cc_emails) && cc_emails.length > 0) {
                const ccUsers = await prisma.users.findMany({
                    where: {
                        id: { in: cc_emails.map(id => parseInt(id)) },
                        is_active: true
                    },
                    select: { email: true }
                });

                const ccEmails = ccUsers.map(u => u.email);
                emailRecipients.push(...ccEmails);
            }

            // Remove duplicates
            const uniqueEmails = [...new Set(emailRecipients)];

            // Send email to all recipients
            if (uniqueEmails.length > 0) {
                await emailService.sendEmail({
                    to: uniqueEmails.join(', '),
                    subject: `New Leave Request - ${newLeave.employees.first_name} ${newLeave.employees.last_name}`,
                    html: `
                        <h2>New Leave Request</h2>
                        <p><strong>Employee:</strong> ${newLeave.employees.first_name} ${newLeave.employees.last_name}</p>
                        <p><strong>Leave Type:</strong> ${leave_type}</p>
                        <p><strong>From:</strong> ${start_date}</p>
                        <p><strong>To:</strong> ${end_date}</p>
                        <p><strong>Total Days:</strong> ${totalDays}</p>
                        <p><strong>Reason:</strong> ${reason || 'N/A'}</p>
                        <p>Please review and approve/reject this leave request.</p>
                    `
                });
            }
        } catch (emailError) {
            console.error('Error sending email notifications:', emailError);
            // Don't fail the request if email fails
        }

        res.status(201).json({
            success: true,
            message: 'Leave request created successfully',
            leave: {
                id: newLeave.id,
                employee_id: newLeave.employee_id,
                leave_type: newLeave.leave_type,
                start_date: newLeave.start_date,
                end_date: newLeave.end_date,
                total_days: parseFloat(newLeave.total_days),
                is_half_day: newLeave.is_half_day,
                half_day_type: newLeave.half_day_type,
                reason: newLeave.reason,
                status: newLeave.status,
                approval_level: newLeave.approval_level,
                applied_to: newLeave.applied_to,
                created_at: newLeave.created_at
            },
            balance_info: balanceCheck
        });

    } catch (error) {
        console.error('Create leave error:', error);
        res.status(500).json({
            success: false,
            error: 'Error creating leave request'
        });
    }
};

/**
 * Approve leave (Manager only)
 */
const approveLeave = async (req, res) => {
    try {
        const { id } = req.params;

        const leave = await prisma.leaves.findUnique({
            where: { id: parseInt(id) },
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        email: true
                    }
                },
                applied_to_user: {
                    select: {
                        email: true,
                        role: true
                    }
                }
            }
        });

        if (!leave) {
            return res.status(404).json({
                success: false,
                error: 'Leave not found'
            });
        }

        if (leave.status !== 'PENDING') {
            return res.status(400).json({
                success: false,
                error: 'Leave is not pending'
            });
        }

        const userRole = req.user.role;

        // Only Manager can approve
        if (userRole !== 'manager' && userRole !== 'admin') {
            return res.status(403).json({
                success: false,
                error: 'Only managers can approve leaves'
            });
        }

        // Check if this manager is the assigned approver (or admin)
        if (userRole === 'manager' && leave.applied_to !== req.user.id) {
            return res.status(403).json({
                success: false,
                error: 'You are not authorized to approve this leave'
            });
        }

        const updateData = {
            manager_approved_by: req.user.id,
            manager_approved_at: new Date(),
            approved_by: req.user.id,
            approved_at: new Date(),
            status: 'APPROVED',
            approval_level: 'approved',
            updated_at: new Date()
        };

        // Update balance on approval
        const year = new Date(leave.start_date).getFullYear();
        await leaveBalanceService.updateBalanceOnApproval(
            leave.employee_id,
            leave.leave_type,
            parseFloat(leave.total_days),
            year
        );

        // Get manager name and format dates
        const managerName = await getApproverName(req.user.id);
        const employeeName = `${leave.employees.first_name} ${leave.employees.last_name}`;
        const appliedDate = formatDate(leave.created_at);
        const startDate = formatDate(leave.start_date);
        const endDate = formatDate(leave.end_date);

        // Get leave type display name if available
        let leaveTypeDisplay = leave.leave_type;
        try {
            const policy = await prisma.leave_policies.findUnique({
                where: { leave_type: leave.leave_type },
                select: { display_name: true }
            });
            if (policy && policy.display_name) {
                leaveTypeDisplay = policy.display_name;
            }
        } catch (error) {
            // Use leave_type if display_name not found
        }

        // Send email to employee
        try {
            await emailService.sendEmail({
                to: leave.employees.email,
                subject: 'Leave Request Approved',
                html: `
                    <p>Dear ${employeeName},</p>
                    <p>This is to inform you that your leave request submitted on ${appliedDate} has been approved.</p>
                    <p><strong>Leave Details:</strong></p>
                    <p>Leave Type: ${leaveTypeDisplay}</p>
                    <p>Leave Period: ${startDate}${leave.is_half_day ? ` (${leave.half_day_type === 'FIRST_HALF' ? 'First Half' : 'Second Half'})` : ''}${!leave.is_half_day && startDate !== endDate ? ` to ${endDate}` : ''}</p>
                    <p>Number of Days: ${parseFloat(leave.total_days)}</p>
                    ${leave.is_half_day ? `<p><strong>Half Day:</strong> ${leave.half_day_type === 'FIRST_HALF' ? 'First Half' : 'Second Half'}</p>` : ''}
                    <p>Kindly hand over your duties to the concerned team member and ensure a smooth transition.</p>
                    <p>Wishing you a pleasant time off.</p>
                    <p>Best Regards,<br>${managerName}</p>
                `
            });
        } catch (emailError) {
            console.error('Error sending email:', emailError);
        }

        const updatedLeave = await prisma.leaves.update({
            where: { id: parseInt(id) },
            data: updateData,
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        email: true
                    }
                }
            }
        });

        res.json({
            success: true,
            message: 'Leave approved successfully',
            leave: {
                id: updatedLeave.id,
                status: updatedLeave.status,
                approval_level: updatedLeave.approval_level,
                manager_approved_by: updatedLeave.manager_approved_by,
                manager_approved_at: updatedLeave.manager_approved_at
            }
        });

    } catch (error) {
        console.error('Approve leave error:', error);
        res.status(500).json({
            success: false,
            error: 'Error approving leave'
        });
    }
};

/**
 * Reject leave (Manager only)
 */
const rejectLeave = async (req, res) => {
    try {
        const { id } = req.params;
        const { rejection_reason } = req.body;

        if (!rejection_reason || rejection_reason.trim() === '') {
            return res.status(400).json({
                success: false,
                error: 'Rejection reason is required'
            });
        }

        const leave = await prisma.leaves.findUnique({
            where: { id: parseInt(id) },
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        email: true
                    }
                }
            }
        });

        if (!leave) {
            return res.status(404).json({
                success: false,
                error: 'Leave not found'
            });
        }

        if (leave.status !== 'PENDING') {
            return res.status(400).json({
                success: false,
                error: 'Leave is not pending'
            });
        }

        const userRole = req.user.role;

        // Check authorization - Only Manager or Admin can reject
        if (userRole === 'manager') {
            if (leave.approval_level === 'manager_pending' && leave.applied_to !== req.user.id) {
                return res.status(403).json({
                    success: false,
                    error: 'You are not authorized to reject this leave'
                });
            }
        } else if (userRole !== 'admin') {
            return res.status(403).json({
                success: false,
                error: 'You are not authorized to reject leaves'
            });
        }

        // Update leave
        const updateData = {
            status: 'REJECTED',
            rejected_by: req.user.id,
            rejected_at: new Date(),
            rejection_reason: rejection_reason.trim(),
            updated_at: new Date()
        };

        const updatedLeave = await prisma.leaves.update({
            where: { id: parseInt(id) },
            data: updateData
        });

        // Update balance (remove from pending, no reduction in used)
        const year = new Date(leave.start_date).getFullYear();
        await leaveBalanceService.updateBalanceOnRejection(
            leave.employee_id,
            leave.leave_type,
            parseFloat(leave.total_days),
            year
        );

        // Get manager name and format dates
        const managerName = await getApproverName(req.user.id);
        const employeeName = `${leave.employees.first_name} ${leave.employees.last_name}`;
        const appliedDate = formatDate(leave.created_at);
        const startDate = formatDate(leave.start_date);
        const endDate = formatDate(leave.end_date);

        // Get leave type display name if available
        let leaveTypeDisplay = leave.leave_type;
        try {
            const policy = await prisma.leave_policies.findUnique({
                where: { leave_type: leave.leave_type },
                select: { display_name: true }
            });
            if (policy && policy.display_name) {
                leaveTypeDisplay = policy.display_name;
            }
        } catch (error) {
            // Use leave_type if display_name not found
        }

        // Send email notification to employee
        try {
            await emailService.sendEmail({
                to: leave.employees.email,
                subject: 'Leave Request Rejected',
                html: `
                    <p>Dear ${employeeName},</p>
                    <p>This is to inform you that your leave request submitted on ${appliedDate} has been rejected.</p>
                    <p><strong>Leave Details:</strong></p>
                    <p>Leave Type: ${leaveTypeDisplay}</p>
                    <p>Leave Period: ${startDate}${leave.is_half_day ? ` (${leave.half_day_type === 'FIRST_HALF' ? 'First Half' : 'Second Half'})` : ''}${!leave.is_half_day && startDate !== endDate ? ` to ${endDate}` : ''}</p>
                    <p>Number of Days: ${parseFloat(leave.total_days)}</p>
                    ${leave.is_half_day ? `<p><strong>Half Day:</strong> ${leave.half_day_type === 'FIRST_HALF' ? 'First Half' : 'Second Half'}</p>` : ''}
                    <p><strong>Rejection Reason:</strong> ${rejection_reason.trim()}</p>
                    <p>Best Regards,<br>${managerName}</p>
                `
            });
        } catch (emailError) {
            console.error('Error sending email:', emailError);
        }

        res.json({
            success: true,
            message: 'Leave rejected successfully',
            leave: {
                id: updatedLeave.id,
                status: updatedLeave.status,
                rejected_by: updatedLeave.rejected_by,
                rejected_at: updatedLeave.rejected_at,
                rejection_reason: updatedLeave.rejection_reason
            }
        });

    } catch (error) {
        console.error('Reject leave error:', error);
        res.status(500).json({
            success: false,
            error: 'Error rejecting leave'
        });
    }
};

/**
 * Update leave (only if PENDING and not yet approved)
 */
const updateLeave = async (req, res) => {
    try {
        const { id } = req.params;
        const { leave_type, start_date, end_date, reason, applied_to, is_half_day, half_day_type } = req.body;

        const leave = await prisma.leaves.findUnique({
            where: { id: parseInt(id) }
        });

        if (!leave) {
            return res.status(404).json({
                success: false,
                error: 'Leave not found'
            });
        }

        if (leave.status !== 'PENDING') {
            return res.status(400).json({
                success: false,
                error: 'Cannot update leave that has been approved/rejected'
            });
        }

        // Employees can only update their own leaves
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp && leave.employee_id !== emp.id) {
                return res.status(403).json({
                    success: false,
                    error: 'You can only update your own leaves'
                });
            }
        }

        const updateData = {
            updated_at: new Date()
        };

        if (leave_type) updateData.leave_type = leave_type.toUpperCase();
        if (reason !== undefined) updateData.reason = reason;
        if (applied_to) {
            // Validate approver
            const approver = await prisma.users.findUnique({
                where: { id: parseInt(applied_to) },
                select: { role: true, is_active: true }
            });

            if (!approver || !approver.is_active || approver.role !== 'manager') {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid approver selected. Must be a Manager'
                });
            }

            updateData.applied_to = parseInt(applied_to);
            updateData.approval_level = 'manager_pending';
        }

        // Handle half-day fields
        const isHalfDay = is_half_day !== undefined ? is_half_day : leave.is_half_day;
        if (is_half_day !== undefined) {
            updateData.is_half_day = is_half_day;
            if (is_half_day) {
                if (!half_day_type || !['FIRST_HALF', 'SECOND_HALF'].includes(half_day_type)) {
                    return res.status(400).json({
                        success: false,
                        error: 'half_day_type must be either FIRST_HALF or SECOND_HALF for half-day leave'
                    });
                }
                updateData.half_day_type = half_day_type;
            } else {
                updateData.half_day_type = null;
            }
        } else if (half_day_type !== undefined) {
            // If half_day_type is provided, is_half_day must be true
            if (!isHalfDay) {
                return res.status(400).json({
                    success: false,
                    error: 'half_day_type can only be set when is_half_day is true'
                });
            }
            if (!['FIRST_HALF', 'SECOND_HALF'].includes(half_day_type)) {
                return res.status(400).json({
                    success: false,
                    error: 'half_day_type must be either FIRST_HALF or SECOND_HALF'
                });
            }
            updateData.half_day_type = half_day_type;
        }

        if (start_date || end_date || is_half_day !== undefined) {
            const start = new Date(start_date || leave.start_date);
            const end = new Date(end_date || leave.end_date);

            let totalDays;
            if (isHalfDay) {
                // For half-day leave, start_date and end_date must be the same
                if (start.toDateString() !== end.toDateString()) {
                    return res.status(400).json({
                        success: false,
                        error: 'For half-day leave, start date and end date must be the same'
                    });
                }
                totalDays = 0.5;
            } else {
                // For full-day leave, calculate normally
                totalDays = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
                if (totalDays <= 0) {
                    return res.status(400).json({
                        success: false,
                        error: 'End date must be after or equal to start date'
                    });
                }
            }

            if (start_date) updateData.start_date = start;
            if (end_date) updateData.end_date = end;
            updateData.total_days = totalDays;

            // If days changed, update balance
            const oldDays = parseFloat(leave.total_days);
            if (totalDays !== oldDays) {
                const year = new Date(updateData.start_date || leave.start_date).getFullYear();
                const oldYear = new Date(leave.start_date).getFullYear();

                // Remove old pending
                await leaveBalanceService.updateBalanceOnRejection(
                    leave.employee_id,
                    leave.leave_type,
                    oldDays,
                    oldYear
                );

                // Add new pending
                await leaveBalanceService.updateBalanceOnApply(
                    leave.employee_id,
                    updateData.leave_type || leave.leave_type,
                    totalDays,
                    year
                );
            }
        }

        if (Object.keys(updateData).length === 1) { // Only updated_at
            return res.status(400).json({
                success: false,
                error: 'No fields to update'
            });
        }

        const updatedLeave = await prisma.leaves.update({
            where: { id: parseInt(id) },
            data: updateData
        });

        res.json({
            success: true,
            message: 'Leave updated successfully',
            leave: updatedLeave
        });

    } catch (error) {
        console.error('Update leave error:', error);
        res.status(500).json({
            success: false,
            error: 'Error updating leave'
        });
    }
};

/**
 * Delete leave (only if PENDING)
 */
const deleteLeave = async (req, res) => {
    try {
        const { id } = req.params;

        const leave = await prisma.leaves.findUnique({
            where: { id: parseInt(id) }
        });

        if (!leave) {
            return res.status(404).json({
                success: false,
                error: 'Leave not found'
            });
        }

        if (leave.status !== 'PENDING') {
            return res.status(400).json({
                success: false,
                error: 'Cannot delete leave that has been approved/rejected'
            });
        }

        // Employees can only delete their own leaves
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp && leave.employee_id !== emp.id) {
                return res.status(403).json({
                    success: false,
                    error: 'You can only delete your own leaves'
                });
            }

            // Withdraw Time Limit Validation (12 hours)
            const startDate = new Date(leave.start_date);
            const now = new Date();
            const diffInMs = startDate - now;
            const diffInHours = diffInMs / (1000 * 60 * 60);

            if (diffInHours < 12) {
                return res.status(400).json({
                    success: false,
                    error: 'Withdrawal is only allowed at least 12 hours before the leave start date.'
                });
            }
        }

        // Update balance (remove from pending)
        const year = new Date(leave.start_date).getFullYear();
        await leaveBalanceService.updateBalanceOnRejection(
            leave.employee_id,
            leave.leave_type,
            parseFloat(leave.total_days),
            year
        );

        await prisma.leaves.delete({
            where: { id: parseInt(id) }
        });

        res.json({
            success: true,
            message: 'Leave deleted successfully'
        });

    } catch (error) {
        console.error('Delete leave error:', error);
        res.status(500).json({
            success: false,
            error: 'Error deleting leave'
        });
    }
};

/**
 * Get all leaves for logged-in user (based on user_id)
 */
const getMyLeaves = async (req, res) => {
    try {
        // Get employee
        const emp = await prisma.employees.findFirst({
            where: { user_id: req.user.id },
            select: { id: true }
        });

        if (!emp) {
            return res.status(404).json({
                success: false,
                error: 'Employee profile not found'
            });
        }

        const { status, leave_type, start_date, end_date } = req.query;

        const where = {
            employee_id: emp.id
        };

        if (status) where.status = status.toUpperCase();
        if (leave_type) where.leave_type = leave_type;

        if (start_date) {
            where.start_date = { gte: new Date(start_date) };
        }
        if (end_date) {
            where.end_date = { lte: new Date(end_date) };
        }

        const leaves = await prisma.leaves.findMany({
            where,
            include: {
                applied_to_user: {
                    select: {
                        id: true,
                        email: true,
                        role: true
                    }
                },
                applied_to_user: {
                    select: {
                        id: true,
                        email: true,
                        role: true
                    }
                },
                manager_approver: {
                    select: {
                        id: true,
                        email: true
                    }
                },
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        employee_code: true
                    }
                }
            },
            orderBy: { created_at: 'desc' }
        });

        const transformedLeaves = leaves.map(leave => ({
            id: leave.id,
            leave_type: leave.leave_type,
            employee_name: leave.employees ? `${leave.employees.first_name} ${leave.employees.last_name}` : 'Me',
            start_date: leave.start_date,
            end_date: leave.end_date,
            total_days: parseFloat(leave.total_days),
            is_half_day: leave.is_half_day || false,
            half_day_type: leave.half_day_type,
            reason: leave.reason,
            status: leave.status,
            approval_level: leave.approval_level,
            applied_to_email: leave.applied_to_user?.email,
            manager_approved_by: leave.manager_approved_by,
            manager_approved_at: leave.manager_approved_at,
            manager_approver_email: leave.manager_approver?.email,
            rejected_by: leave.rejected_by,
            rejected_at: leave.rejected_at,
            rejection_reason: leave.rejection_reason,
            created_at: leave.created_at,
            updated_at: leave.updated_at
        }));

        res.json({
            success: true,
            count: transformedLeaves.length,
            leaves: transformedLeaves
        });

    } catch (error) {
        console.error('Get my leaves error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching leaves'
        });
    }
};

/**
 * Get remaining leaves for logged-in user
 */
const getMyRemainingLeaves = async (req, res) => {
    try {
        const { year } = req.query;
        const currentYear = year ? parseInt(year) : new Date().getFullYear();

        // Get employee
        const emp = await prisma.employees.findFirst({
            where: { user_id: req.user.id },
            select: { id: true, gender: true }
        });

        if (!emp) {
            return res.status(404).json({
                success: false,
                error: 'Employee profile not found'
            });
        }

        const balances = await leaveBalanceService.getEmployeeBalances(emp.id, currentYear);

        // Filter balances based on gender eligibility and format response
        const resolvedBalances = await Promise.all(
            balances.map(async (balance) => {
                const policy = await prisma.leave_policies.findUnique({
                    where: { leave_type: balance.leave_type },
                    select: { policy_config: true, display_name: true }
                });

                if (!policy) return null;

                const config = policy.policy_config;
                if (config.eligibility && config.eligibility.gender_restriction) {
                    const genderRestriction = config.eligibility.gender_restriction.toLowerCase();
                    const employeeGender = emp.gender ? emp.gender.toLowerCase() : null;

                    if (genderRestriction === 'female' && employeeGender !== 'female') {
                        return null;
                    }
                    if (genderRestriction === 'male' && employeeGender !== 'male') {
                        return null;
                    }
                }

                return {
                    leave_type: balance.leave_type,
                    display_name: policy.display_name,
                    allocated: balance.allocated,
                    used: balance.used,
                    pending: balance.pending,
                    available: balance.available,
                    remaining: balance.available // Same as available
                };
            })
        );

        const finalBalances = resolvedBalances.filter(b => b !== null);

        res.json({
            success: true,
            year: currentYear,
            balances: finalBalances
        });

    } catch (error) {
        console.error('Get remaining leaves error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching remaining leaves'
        });
    }
};

/**
 * Get leave statistics
 */
const getLeaveStats = async (req, res) => {
    try {
        const where = {};

        // Filter by employee (for employee role)
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp) {
                where.employee_id = emp.id;
            }
        }

        const [total, pending, approved, rejected] = await Promise.all([
            prisma.leaves.count({ where }),
            prisma.leaves.count({ where: { ...where, status: 'PENDING' } }),
            prisma.leaves.count({ where: { ...where, status: 'APPROVED' } }),
            prisma.leaves.count({ where: { ...where, status: 'REJECTED' } })
        ]);

        res.json({
            success: true,
            stats: {
                total_leaves: total,
                pending,
                approved,
                rejected
            }
        });

    } catch (error) {
        console.error('Get leave stats error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching statistics'
        });
    }
};

module.exports = {
    getAllLeaves,
    getLeaveById,
    getPendingLeaves,
    getMyLeaveBalances,
    getMyManagerEmail,
    getHRAndManagerEmails,
    getAvailableApprovers,
    getAvailableLeaveTypes,
    getMyLeaves,
    getMyRemainingLeaves,
    createLeave,
    updateLeave,
    approveLeave,
    rejectLeave,
    deleteLeave,
    getLeaveStats
};




