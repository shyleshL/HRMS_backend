const prisma = require('../config/prisma');

/**
 * Leave Balance Service
 * Handles all leave balance calculations and updates based on leave_policies
 */

/**
 * Calculate initial allocation for an employee based on leave policy and joining date
 * @param {number} employeeId - Employee ID
 * @param {string} leaveType - Leave type (CL, SL, EL, etc.)
 * @param {number} year - Calendar year
 * @returns {Promise<number>} - Allocated days
 */
const calculateInitialAllocation = async (employeeId, leaveType, year) => {
    try {
        // Get employee details with user link to get created_at as fallback
        const employee = await prisma.employees.findUnique({
            where: { id: employeeId },
            select: {
                date_of_joining: true,
                gender: true,
                users: {
                    select: { created_at: true }
                }
            }
        });

        if (!employee) {
            return 0;
        }

        // Determine effective joining date
        // Priority: 1. employees.date_of_joining, 2. users.created_at, 3. Current year start (safe fallback to give full/prorated balance)
        let joiningDate;
        if (employee.date_of_joining) {
            joiningDate = new Date(employee.date_of_joining);
        } else if (employee.users && employee.users.created_at) {
            joiningDate = new Date(employee.users.created_at);
        } else {
            // Ultimate fallback: Assume joined at start of this year to allow usage
            joiningDate = new Date(year, 0, 1);
        }

        // Get leave policy
        const policy = await prisma.leave_policies.findUnique({
            where: { leave_type: leaveType },
            select: { policy_config: true, is_active: true }
        });

        if (!policy || !policy.is_active) {
            return 0;
        }

        const config = policy.policy_config;

        // Check gender eligibility
        if (config.eligibility && config.eligibility.gender_restriction) {
            const genderRestriction = config.eligibility.gender_restriction.toLowerCase();
            const employeeGender = employee.gender ? employee.gender.toLowerCase() : null;

            // If gender not specified in employee profile, we might still want to allow? 
            // Better to match strictly but maybe warn or assume eligible if null?
            // Strict match for now:
            if (genderRestriction === 'female' && employeeGender !== 'female') {
                return 0; // Male employee, female-only leave
            }
            if (genderRestriction === 'male' && employeeGender !== 'male') {
                return 0; // Female employee, male-only leave
            }
        }

        const yearStart = new Date(year, 0, 1);
        const yearEnd = new Date(year, 11, 31);

        // If employee joined after year end, no allocation
        if (joiningDate > yearEnd) {
            return 0;
        }

        // Determine start month based on joining date
        // If joining date is 1-15: eligible for that month
        // If joining date is 16-31: not eligible for that month, starts from next month
        const joiningDay = joiningDate.getDate();
        const joiningMonth = joiningDate.getMonth();
        const joiningYear = joiningDate.getFullYear();

        let startMonth = joiningMonth;
        let startYear = joiningYear;

        // If joining after 15th, start from next month
        if (joiningDay > 15) {
            startMonth = joiningMonth + 1;
            if (startMonth > 11) {
                startMonth = 0;
                startYear = joiningYear + 1;
            }
        }

        // If annual credit timing
        if (config.credit_timing === 'annual') {
            // For annual credits, check if employee joined in this year
            if (joiningYear > year) {
                return 0; // Joined in future year
            }
            if (joiningYear < year) {
                // Joined in previous year, full quota
                return config.yearly_quota || 0;
            }
            // Joined in same year
            if (config.prorated_for_mid_year_joiners) {
                // Calculate months from start month to year end
                const monthsFromStart = 12 - startMonth;
                const yearlyQuota = config.yearly_quota || 0;
                return Math.round((yearlyQuota / 12) * monthsFromStart * 100) / 100;
            } else {
                // Not prorated, full quota if joined before year end
                return config.yearly_quota || 0;
            }
        }

        // If monthly credit timing
        if (config.credit_timing === 'monthly') {
            const monthlyRate = config.monthly_accrual_rate || 0;
            const accrual_timing = config.accrual_timing || 'start_of_month'; // 'start_of_month' or 'end_of_month'

            // If employee joined in a previous year, calculate full year
            if (joiningYear < year) {
                return Math.round(monthlyRate * 12 * 100) / 100;
            }

            // If employee joined in future year, no allocation
            if (joiningYear > year) {
                return 0;
            }

            // Employee joined in same year
            // Calculate months from start month to December
            let monthsToCredit = 0;

            // If start month is in this year
            if (startYear === year) {
                // For start_of_month: credit from start month
                // For end_of_month: credit from next month (since credit happens at end)
                if (accrual_timing === 'end_of_month') {
                    // If joining after 15th, already accounted in startMonth calculation
                    // For end_of_month, we credit at the end, so start from next month
                    monthsToCredit = 12 - (startMonth + 1);
                    if (monthsToCredit < 0) monthsToCredit = 0;
                } else {
                    // start_of_month (default)
                    monthsToCredit = 12 - startMonth;
                }
            } else if (startYear < year) {
                // Started in previous year, full year
                monthsToCredit = 12;
            } else {
                // Future year
                monthsToCredit = 0;
            }

            return Math.round(monthlyRate * monthsToCredit * 100) / 100;
        }

        // Special leave types: Marriage Leave (one-time)
        if (leaveType === 'ML' || leaveType === 'MARRIAGE') {
            // Check if employee has already used marriage leave
            const existingMarriageLeaves = await prisma.leaves.findMany({
                where: {
                    employee_id: employeeId,
                    leave_type: { in: ['ML', 'MARRIAGE'] },
                    status: 'APPROVED'
                }
            });

            if (existingMarriageLeaves.length > 0) {
                return 0; // Already used, no more allocation
            }

            // Return configured days for marriage leave
            return config.number_of_days || 0;
        }

        // Special leave types: Paternity Leave / Maternity Leave (one-time / event based)
        if (['PL', 'PATERNITY', 'MATERNITY', 'PAT', 'MAT'].includes(leaveType)) {
            // Basic implementation: if gender matches (already checked above), give full quota.
            // We can assume these renew or are per-event, but "initial allocation" usually means "per year" or "lifetime".
            // If per year (annual credit timing), it would have been caught above. 
            // If it falls here, it's likely "one_time" or "manual" timing.
            // We return the configured number of days directly.
            // If we need to check if used *this year*, we can add that, but usually these are just available if policy active.
            return config.number_of_days || config.yearly_quota || 0;
        }

        // Special leave types: Sabbatical Leave
        if (leaveType === 'SAB' || leaveType === 'SABBATICAL') {
            const minYears = config.min_years_required || 0;
            const maxDays = config.max_days || 0;
            const maxMonths = config.max_months || 0;

            // Calculate years of service
            const currentDate = new Date();
            const yearsOfService = (currentDate - joiningDate) / (1000 * 60 * 60 * 24 * 365);

            if (yearsOfService < minYears) {
                return 0; // Not eligible yet
            }

            // Return max days or months (convert months to days if needed)
            if (maxMonths > 0) {
                return maxMonths * 30; // Approximate days (can be configured more precisely)
            }
            return maxDays || 0;
        }

        return 0;
    } catch (error) {
        console.error('Error calculating initial allocation:', error);
        return 0;
    }
};

/**
 * Get or create leave balance for employee
 * @param {number} employeeId - Employee ID
 * @param {string} leaveType - Leave type
 * @param {number} year - Calendar year
 * @returns {Promise<Object>} - Leave balance record
 */
const getOrCreateBalance = async (employeeId, leaveType, year) => {
    try {
        let balance = await prisma.employee_leave_balances.findUnique({
            where: {
                employee_id_leave_type_year: {
                    employee_id: employeeId,
                    leave_type: leaveType,
                    year: year
                }
            }
        });

        if (!balance) {
            // Calculate initial allocation
            const allocated = await calculateInitialAllocation(employeeId, leaveType, year);

            balance = await prisma.employee_leave_balances.create({
                data: {
                    employee_id: employeeId,
                    leave_type: leaveType,
                    year: year,
                    allocated: allocated,
                    used: 0,
                    pending: 0,
                    available: allocated
                }
            });
        }

        return balance;
    } catch (error) {
        console.error('Error getting/creating balance:', error);
        throw error;
    }
};

/**
 * Update balance when leave is applied (pending)
 * @param {number} employeeId - Employee ID
 * @param {string} leaveType - Leave type
 * @param {number} days - Number of days
 * @param {number} year - Calendar year
 */
const updateBalanceOnApply = async (employeeId, leaveType, days, year) => {
    try {
        const balance = await getOrCreateBalance(employeeId, leaveType, year);

        const newPending = parseFloat(balance.pending) + days;
        const newAvailable = parseFloat(balance.allocated) - parseFloat(balance.used) - newPending;

        await prisma.employee_leave_balances.update({
            where: { id: balance.id },
            data: {
                pending: newPending,
                available: Math.max(0, newAvailable),
                updated_at: new Date()
            }
        });
    } catch (error) {
        console.error('Error updating balance on apply:', error);
        throw error;
    }
};

/**
 * Update balance when leave is approved
 * @param {number} employeeId - Employee ID
 * @param {string} leaveType - Leave type
 * @param {number} days - Number of days
 * @param {number} year - Calendar year
 */
const updateBalanceOnApproval = async (employeeId, leaveType, days, year) => {
    try {
        const balance = await getOrCreateBalance(employeeId, leaveType, year);

        const newUsed = parseFloat(balance.used) + days;
        const newPending = Math.max(0, parseFloat(balance.pending) - days);
        const newAvailable = parseFloat(balance.allocated) - newUsed - newPending;

        await prisma.employee_leave_balances.update({
            where: { id: balance.id },
            data: {
                used: newUsed,
                pending: newPending,
                available: Math.max(0, newAvailable),
                updated_at: new Date()
            }
        });
    } catch (error) {
        console.error('Error updating balance on approval:', error);
        throw error;
    }
};

/**
 * Update balance when leave is rejected
 * @param {number} employeeId - Employee ID
 * @param {string} leaveType - Leave type
 * @param {number} days - Number of days
 * @param {number} year - Calendar year
 */
const updateBalanceOnRejection = async (employeeId, leaveType, days, year) => {
    try {
        const balance = await getOrCreateBalance(employeeId, leaveType, year);

        const newPending = Math.max(0, parseFloat(balance.pending) - days);
        const newAvailable = parseFloat(balance.allocated) - parseFloat(balance.used) - newPending;

        await prisma.employee_leave_balances.update({
            where: { id: balance.id },
            data: {
                pending: newPending,
                available: Math.max(0, newAvailable),
                updated_at: new Date()
            }
        });
    } catch (error) {
        console.error('Error updating balance on rejection:', error);
        throw error;
    }
};

/**
 * Get employee's leave balances for a year
 * @param {number} employeeId - Employee ID
 * @param {number} year - Calendar year (optional, defaults to current year)
 * @returns {Promise<Array>} - Array of leave balances
 */
const getEmployeeBalances = async (employeeId, year = null) => {
    try {
        if (!year) {
            year = new Date().getFullYear();
        }

        const balances = await prisma.employee_leave_balances.findMany({
            where: {
                employee_id: employeeId,
                year: year
            },
            orderBy: {
                leave_type: 'asc'
            }
        });

        // Get all active leave policies and ensure balance exists for each
        const policies = await prisma.leave_policies.findMany({
            where: { is_active: true }
        });

        const result = [];

        for (const policy of policies) {
            let balance = balances.find(b => b.leave_type === policy.leave_type);

            if (!balance) {
                // Create balance if doesn't exist
                balance = await getOrCreateBalance(employeeId, policy.leave_type, year);
            }

            // Get upcoming leave
            const upcomingLeave = await prisma.leaves.findFirst({
                where: {
                    employee_id: employeeId,
                    leave_type: balance.leave_type,
                    status: 'APPROVED',
                    start_date: {
                        gte: new Date()
                    }
                },
                orderBy: {
                    start_date: 'asc'
                },
                select: {
                    start_date: true
                }
            });

            // Calculate expiry (Default to end of year or based on policy in future)
            const expiryDate = new Date(year, 11, 31); // Dec 31st

            result.push({
                leave_type: balance.leave_type,
                display_name: policy.display_name,
                allocated: parseFloat(balance.allocated),
                used: parseFloat(balance.used),
                pending: parseFloat(balance.pending),
                available: parseFloat(balance.available),
                year: balance.year,
                upcoming_leave: upcomingLeave ? upcomingLeave.start_date : null,
                expiry_date: expiryDate
            });
        }

        return result;
    } catch (error) {
        console.error('Error getting employee balances:', error);
        throw error;
    }
};

/**
 * Check if employee has sufficient balance
 * @param {number} employeeId - Employee ID
 * @param {string} leaveType - Leave type
 * @param {number} days - Number of days requested
 * @param {number} year - Calendar year
 * @returns {Promise<Object>} - { hasBalance: boolean, available: number, message: string }
 */
const checkBalanceAvailability = async (employeeId, leaveType, days, year = null) => {
    try {
        if (!year) {
            year = new Date().getFullYear();
        }

        const balance = await getOrCreateBalance(employeeId, leaveType, year);
        const available = parseFloat(balance.available);

        return {
            hasBalance: available >= days,
            available: available,
            allocated: parseFloat(balance.allocated),
            used: parseFloat(balance.used),
            pending: parseFloat(balance.pending),
            message: available >= days
                ? 'Sufficient balance available'
                : `Insufficient balance. Available: ${available} days, Requested: ${days} days`
        };
    } catch (error) {
        console.error('Error checking balance availability:', error);
        throw error;
    }
};

/**
 * Recalculate all balances for an employee (useful when policy changes)
 * @param {number} employeeId - Employee ID
 * @param {number} year - Calendar year
 */
const recalculateEmployeeBalances = async (employeeId, year = null) => {
    try {
        if (!year) {
            year = new Date().getFullYear();
        }

        const policies = await prisma.leave_policies.findMany({
            where: { is_active: true }
        });

        for (const policy of policies) {
            const allocated = await calculateInitialAllocation(employeeId, policy.leave_type, year);

            // Get existing balance to preserve used/pending
            const existing = await prisma.employee_leave_balances.findUnique({
                where: {
                    employee_id_leave_type_year: {
                        employee_id: employeeId,
                        leave_type: policy.leave_type,
                        year: year
                    }
                }
            });

            if (existing) {
                const available = allocated - parseFloat(existing.used) - parseFloat(existing.pending);

                await prisma.employee_leave_balances.update({
                    where: { id: existing.id },
                    data: {
                        allocated: allocated,
                        available: Math.max(0, available),
                        last_calculated_at: new Date(),
                        updated_at: new Date()
                    }
                });
            } else {
                await prisma.employee_leave_balances.create({
                    data: {
                        employee_id: employeeId,
                        leave_type: policy.leave_type,
                        year: year,
                        allocated: allocated,
                        used: 0,
                        pending: 0,
                        available: allocated
                    }
                });
            }
        }
    } catch (error) {
        console.error('Error recalculating balances:', error);
        throw error;
    }
};

module.exports = {
    calculateInitialAllocation,
    getOrCreateBalance,
    updateBalanceOnApply,
    updateBalanceOnApproval,
    updateBalanceOnRejection,
    getEmployeeBalances,
    checkBalanceAvailability,
    recalculateEmployeeBalances
};
