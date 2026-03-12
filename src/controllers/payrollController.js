/**
 * Payroll Controller
 * 
 * Handles all payroll operations including:
 * - Payroll processing with attendance/leave integration
 * - Approval workflow
 * - Statutory calculations (all configurable)
 * - Employee payroll profiles
 * - Tax summaries
 */

const prisma = require('../config/prisma');
const { 
    calculateEmployeePayroll,
    calculateWorkingDays
} = require('../services/payrollCalculationService');

// Helper: Get month index
const getMonthIndex = (monthName) => {
    const months = {
        'january': 0, 'february': 1, 'march': 2, 'april': 3,
        'may': 4, 'june': 5, 'july': 6, 'august': 7,
        'september': 8, 'october': 9, 'november': 10, 'december': 11
    };
    return months[monthName?.toLowerCase()] ?? 0;
};

/**
 * Create audit log entry
 */
const createAuditLog = async (payrollRunId, employeeId, action, changedBy, changes = null, comments = null) => {
    try {
        await prisma.payroll_audit_logs.create({
            data: {
                payroll_run_id: payrollRunId,
                employee_id: employeeId,
                action,
                changed_by: changedBy,
                changes: changes ? JSON.parse(JSON.stringify(changes)) : null,
                comments
            }
        });
    } catch (error) {
        console.error('Error creating audit log:', error);
        // Don't fail the main operation if audit log fails
    }
};

/**
 * 1. Run Payroll for a Month (Creates DRAFT)
 */
const runPayroll = async (req, res) => {
    try {
        const { month, year } = req.body;

        if (!month || !year) {
            return res.status(400).json({ error: 'Month and year are required' });
        }

        // Check if already exists (in any status except REJECTED)
        const existingRun = await prisma.payroll_runs.findFirst({
            where: { 
                month, 
                year,
                status: { not: 'REJECTED' }
            }
        });

        if (existingRun && existingRun.status === 'LOCKED') {
            return res.status(400).json({ error: 'Payroll is locked for this month and cannot be reprocessed' });
        }

        if (existingRun) {
            return res.status(400).json({ error: `Payroll already exists for ${month} ${year} with status: ${existingRun.status}` });
        }

        // Calculate working days
        const workingDays = await calculateWorkingDays(year, month);

        // Transaction for payroll run
        const result = await prisma.$transaction(async (tx) => {
            // Create Payroll Run (DRAFT status)
            const payrollRun = await tx.payroll_runs.create({
                data: {
                    month,
                    year,
                    processed_by: req.user.id,
                    status: 'DRAFT',
                    working_days: workingDays
                }
            });

            // Create audit log
            await createAuditLog(payrollRun.id, null, 'created', req.user.id, { month, year });

            // Fetch all active employees with salary structure and payroll profile
            const employees = await tx.employees.findMany({
                where: { 
                    is_active: true,
                    date_of_joining: {
                        lte: new Date(year, getMonthIndex(month) + 1, 0) // Joined before month end
                    }
                },
                include: {
                    salary_structures: true,
                    employee_payroll_profiles: true
                }
            });

            let totalPayout = 0;
            let totalGross = 0;
            let processedCount = 0;

            for (const emp of employees) {
                // Skip if no salary structure
                if (!emp.salary_structures) continue;

                try {
                    // Calculate payroll using service
                    const payrollData = await calculateEmployeePayroll(
                        emp.id,
                        year,
                        month,
                        emp.salary_structures,
                        emp.employee_payroll_profiles
                    );

                    // Insert Payslip
                    await tx.payslips.create({
                        data: {
                            payroll_run_id: payrollRun.id,
                            employee_id: emp.id,
                            basic_salary: payrollData.basic_salary,
                            hra: payrollData.hra,
                            allowances: payrollData.allowances,
                            gross_salary: payrollData.gross_salary,
                            adjusted_gross: payrollData.adjusted_gross,
                            pf_deduction: payrollData.pf_deduction,
                            esi_deduction: payrollData.esi_deduction,
                            pt_deduction: payrollData.pt_deduction,
                            tds_deduction: payrollData.tds_deduction,
                            lop_deduction: payrollData.lop_deduction,
                            total_deductions: payrollData.total_deductions,
                            net_salary: payrollData.net_salary,
                            total_working_days: payrollData.total_working_days,
                            present_days: payrollData.present_days,
                            absent_days: payrollData.absent_days,
                            paid_leaves: payrollData.paid_leaves,
                            unpaid_leaves: payrollData.unpaid_leaves,
                            half_day_leaves: payrollData.half_day_leaves,
                            calculation_details: payrollData.calculation_details,
                            payment_status: 'Pending'
                        }
                    });

                    totalPayout += payrollData.net_salary;
                    totalGross += payrollData.gross_salary;
                    processedCount++;
                } catch (error) {
                    console.error(`Error processing payroll for employee ${emp.id}:`, error);
                    // Continue with other employees
                }
            }

            // Update Payroll Run totals
            await tx.payroll_runs.update({
                where: { id: payrollRun.id },
                data: {
                    total_payout: totalPayout,
                    total_gross: totalGross,
                    total_employees: processedCount
                }
            });

            return { 
                runId: payrollRun.id, 
                totalPayout, 
                totalGross, 
                totalEmployees: processedCount,
                workingDays 
            };
        });

        res.json({ 
            message: 'Payroll draft created successfully', 
            ...result,
            status: 'DRAFT'
        });

    } catch (error) {
        console.error('Run payroll error:', error);
        res.status(500).json({ error: 'Error processing payroll', details: error.message });
    }
};

/**
 * 2. Submit Payroll for Approval
 */
const submitPayroll = async (req, res) => {
    try {
        const { runId } = req.params;

        const payrollRun = await prisma.payroll_runs.findUnique({
            where: { id: parseInt(runId) }
        });

        if (!payrollRun) {
            return res.status(404).json({ error: 'Payroll run not found' });
        }

        if (payrollRun.status !== 'DRAFT') {
            return res.status(400).json({ error: `Payroll cannot be submitted. Current status: ${payrollRun.status}` });
        }

        // Update status to PENDING_APPROVAL
        const updated = await prisma.payroll_runs.update({
            where: { id: parseInt(runId) },
            data: {
                status: 'PENDING_APPROVAL',
                updated_at: new Date()
            }
        });

        // Create approval entries for approval levels
        const approvalLevels = ['manager', 'finance']; // Can be configured
        for (const level of approvalLevels) {
            await prisma.payroll_approvals.create({
                data: {
                    payroll_run_id: parseInt(runId),
                    approval_level: level,
                    status: 'pending'
                }
            });
        }

        await createAuditLog(parseInt(runId), null, 'submitted', req.user.id, null, 'Submitted for approval');

        res.json({ message: 'Payroll submitted for approval', payrollRun: updated });
    } catch (error) {
        console.error('Submit payroll error:', error);
        res.status(500).json({ error: 'Error submitting payroll' });
    }
};

/**
 * 3. Approve Payroll
 */
const approvePayroll = async (req, res) => {
    try {
        const { runId } = req.params;
        const { approval_level, comments } = req.body;

        const payrollRun = await prisma.payroll_runs.findUnique({
            where: { id: parseInt(runId) },
            include: {
                payroll_approvals: true
            }
        });

        if (!payrollRun) {
            return res.status(404).json({ error: 'Payroll run not found' });
        }

        if (payrollRun.status !== 'PENDING_APPROVAL') {
            return res.status(400).json({ error: `Payroll cannot be approved. Current status: ${payrollRun.status}` });
        }

        // Update approval
        await prisma.payroll_approvals.updateMany({
            where: {
                payroll_run_id: parseInt(runId),
                approval_level: approval_level || 'finance',
                status: 'pending'
            },
            data: {
                status: 'approved',
                approver_id: req.user.id,
                approved_at: new Date(),
                comments
            }
        });

        // Check if all approvals are done
        const pendingApprovals = await prisma.payroll_approvals.count({
            where: {
                payroll_run_id: parseInt(runId),
                status: 'pending'
            }
        });

        let newStatus = 'PENDING_APPROVAL';
        if (pendingApprovals === 0) {
            newStatus = 'APPROVED';
        }

        // Update payroll run status
        const updated = await prisma.payroll_runs.update({
            where: { id: parseInt(runId) },
            data: {
                status: newStatus,
                approved_by: req.user.id,
                approved_at: new Date(),
                updated_at: new Date()
            }
        });

        await createAuditLog(parseInt(runId), null, 'approved', req.user.id, { approval_level, newStatus }, comments);

        res.json({ message: 'Payroll approved', payrollRun: updated });
    } catch (error) {
        console.error('Approve payroll error:', error);
        res.status(500).json({ error: 'Error approving payroll' });
    }
};

/**
 * 4. Reject Payroll
 */
const rejectPayroll = async (req, res) => {
    try {
        const { runId } = req.params;
        const { rejection_reason } = req.body;

        if (!rejection_reason) {
            return res.status(400).json({ error: 'Rejection reason is required' });
        }

        const payrollRun = await prisma.payroll_runs.findUnique({
            where: { id: parseInt(runId) }
        });

        if (!payrollRun) {
            return res.status(404).json({ error: 'Payroll run not found' });
        }

        if (!['DRAFT', 'PENDING_APPROVAL'].includes(payrollRun.status)) {
            return res.status(400).json({ error: `Payroll cannot be rejected. Current status: ${payrollRun.status}` });
        }

        const updated = await prisma.payroll_runs.update({
            where: { id: parseInt(runId) },
            data: {
                status: 'REJECTED',
                rejection_reason,
                rejection_by: req.user.id,
                rejection_at: new Date(),
                updated_at: new Date()
            }
        });

        // Mark all pending approvals as rejected
        await prisma.payroll_approvals.updateMany({
            where: {
                payroll_run_id: parseInt(runId),
                status: 'pending'
            },
            data: {
                status: 'rejected',
                approver_id: req.user.id,
                approved_at: new Date(),
                comments: rejection_reason
            }
        });

        await createAuditLog(parseInt(runId), null, 'rejected', req.user.id, null, rejection_reason);

        res.json({ message: 'Payroll rejected', payrollRun: updated });
    } catch (error) {
        console.error('Reject payroll error:', error);
        res.status(500).json({ error: 'Error rejecting payroll' });
    }
};

/**
 * 5. Lock Payroll (Final Step - Makes it immutable)
 */
const lockPayroll = async (req, res) => {
    try {
        const { runId } = req.params;

        const payrollRun = await prisma.payroll_runs.findUnique({
            where: { id: parseInt(runId) }
        });

        if (!payrollRun) {
            return res.status(404).json({ error: 'Payroll run not found' });
        }

        if (payrollRun.status !== 'APPROVED') {
            return res.status(400).json({ error: `Payroll must be APPROVED before locking. Current status: ${payrollRun.status}` });
        }

        const updated = await prisma.payroll_runs.update({
            where: { id: parseInt(runId) },
            data: {
                status: 'LOCKED',
                locked_at: new Date(),
                updated_at: new Date()
            }
        });

        await createAuditLog(parseInt(runId), null, 'locked', req.user.id, null, 'Payroll locked - no further modifications allowed');

        res.json({ message: 'Payroll locked successfully', payrollRun: updated });
    } catch (error) {
        console.error('Lock payroll error:', error);
        res.status(500).json({ error: 'Error locking payroll' });
    }
};

/**
 * 6. Unlock Payroll (Admin only - for corrections)
 */
const unlockPayroll = async (req, res) => {
    try {
        const { runId } = req.params;
        const { reason } = req.body;

        if (!reason) {
            return res.status(400).json({ error: 'Unlock reason is required' });
        }

        const payrollRun = await prisma.payroll_runs.findUnique({
            where: { id: parseInt(runId) }
        });

        if (!payrollRun) {
            return res.status(404).json({ error: 'Payroll run not found' });
        }

        if (payrollRun.status !== 'LOCKED') {
            return res.status(400).json({ error: `Only LOCKED payroll can be unlocked. Current status: ${payrollRun.status}` });
        }

        const updated = await prisma.payroll_runs.update({
            where: { id: parseInt(runId) },
            data: {
                status: 'APPROVED',
                locked_at: null,
                updated_at: new Date()
            }
        });

        await createAuditLog(parseInt(runId), null, 'unlocked', req.user.id, null, `Unlocked: ${reason}`);

        res.json({ message: 'Payroll unlocked', payrollRun: updated });
    } catch (error) {
        console.error('Unlock payroll error:', error);
        res.status(500).json({ error: 'Error unlocking payroll' });
    }
};

/**
 * 7. Get Payroll Runs (History)
 */
const getPayrollRuns = async (req, res) => {
    try {
        const { status, year } = req.query;

        const where = {};
        if (status) where.status = status;
        if (year) where.year = parseInt(year);

        const runs = await prisma.payroll_runs.findMany({
            where,
            include: {
                users: {
                    select: { id: true, email: true }
                },
                approver: {
                    select: { id: true, email: true }
                },
                payroll_approvals: {
                    include: {
                        approver: {
                            select: { id: true, email: true }
                        }
                    }
                }
            },
            orderBy: { created_at: 'desc' }
        });

        res.json({ runs });
    } catch (error) {
        console.error('Get payroll runs error:', error);
        res.status(500).json({ error: 'Error fetching payroll history' });
    }
};

/**
 * 8. Get Payroll Preview (Before submitting)
 */
const getPayrollPreview = async (req, res) => {
    try {
        const { runId } = req.params;

        const payrollRun = await prisma.payroll_runs.findUnique({
            where: { id: parseInt(runId) },
            include: {
                payslips: {
                    include: {
                        employees: {
                            select: {
                                id: true,
                                first_name: true,
                                last_name: true,
                                employee_code: true
                            }
                        }
                    }
                }
            }
        });

        if (!payrollRun) {
            return res.status(404).json({ error: 'Payroll run not found' });
        }

        res.json({ payrollRun });
    } catch (error) {
        console.error('Get payroll preview error:', error);
        res.status(500).json({ error: 'Error fetching payroll preview' });
    }
};

/**
 * 9. Get Payslips for Employee
 */
const getEmployeePayslips = async (req, res) => {
    try {
        let empId = req.params.employeeId;
        
        // If employee, force their own ID
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (!emp) return res.status(404).json({ error: 'Employee not found' });
            empId = emp.id;
        }

        const payslips = await prisma.payslips.findMany({
            where: { employee_id: parseInt(empId) },
            include: {
                payroll_runs: {
                    select: { 
                        id: true,
                        month: true, 
                        year: true, 
                        status: true,
                        created_at: true 
                    }
                }
            },
            orderBy: {
                payroll_runs: { 
                    year: 'desc',
                    created_at: 'desc'
                }
            }
        });

        const transformedPayslips = payslips.map(p => ({
            ...p,
            month: p.payroll_runs?.month,
            year: p.payroll_runs?.year,
            payroll_status: p.payroll_runs?.status
        }));

        res.json({ payslips: transformedPayslips });
    } catch (error) {
        console.error('Get payslips error:', error);
        res.status(500).json({ error: 'Error fetching payslips' });
    }
};

/**
 * 10. Get Payslip Details
 */
const getPayslipById = async (req, res) => {
    try {
        const { id } = req.params;

        const payslip = await prisma.payslips.findUnique({
            where: { id: parseInt(id) },
            include: {
                payroll_runs: {
                    select: { 
                        month: true, 
                        year: true,
                        status: true
                    }
                },
                employees: {
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        employee_code: true,
                        position: true,
                        pan_number: true,
                        departments: {
                            select: { name: true }
                        }
                    }
                }
            }
        });

        if (!payslip) return res.status(404).json({ error: 'Payslip not found' });

        // Access Control
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp && emp.id !== payslip.employee_id) {
                return res.status(403).json({ error: 'Unauthorized' });
            }
        }

        const transformedPayslip = {
            ...payslip,
            month: payslip.payroll_runs?.month,
            year: payslip.payroll_runs?.year,
            payroll_status: payslip.payroll_runs?.status,
            employee: {
                first_name: payslip.employees?.first_name,
                last_name: payslip.employees?.last_name,
                employee_code: payslip.employees?.employee_code,
                designation: payslip.employees?.position,
                department: payslip.employees?.departments?.name,
                pan_number: payslip.employees?.pan_number
            }
        };

        res.json({ payslip: transformedPayslip });
    } catch (error) {
        console.error('Get payslip detail error:', error);
        res.status(500).json({ error: 'Error fetching payslip details' });
    }
};

/**
 * 11. Update Salary Structure
 */
const updateSalaryStructure = async (req, res) => {
    try {
        const { 
            employee_id, 
            basic_salary, 
            hra, 
            conveyance,
            medical_allowance,
            special_allowance,
            effective_from 
        } = req.body;

        if (!employee_id || !basic_salary) {
            return res.status(400).json({ error: 'Employee ID and basic salary are required' });
        }

        const structure = await prisma.salary_structures.upsert({
            where: { employee_id: parseInt(employee_id) },
            update: {
                basic_salary: parseFloat(basic_salary),
                hra: parseFloat(hra || 0),
                conveyance: parseFloat(conveyance || 0),
                medical_allowance: parseFloat(medical_allowance || 0),
                special_allowance: parseFloat(special_allowance || 0),
                effective_from: effective_from ? new Date(effective_from) : new Date(),
                updated_at: new Date()
            },
            create: {
                employee_id: parseInt(employee_id),
                basic_salary: parseFloat(basic_salary),
                hra: parseFloat(hra || 0),
                conveyance: parseFloat(conveyance || 0),
                medical_allowance: parseFloat(medical_allowance || 0),
                special_allowance: parseFloat(special_allowance || 0),
                effective_from: effective_from ? new Date(effective_from) : new Date()
            }
        });

        res.json({ message: 'Salary structure updated', structure });
    } catch (error) {
        console.error('Update salary error:', error);
        res.status(500).json({ error: 'Error updating salary structure', details: error.message });
    }
};

/**
 * 12. Get Statutory Rules
 */
const getStatutoryRules = async (req, res) => {
    try {
        const { rule_type, state } = req.query;

        const where = { is_active: true };
        if (rule_type) where.rule_type = rule_type;
        if (state) where.state = state;

        const rules = await prisma.statutory_rules.findMany({
            where,
            include: {
                updated_by_user: {
                    select: { id: true, email: true }
                }
            },
            orderBy: [
                { rule_type: 'asc' },
                { rule_name: 'asc' }
            ]
        });

        res.json({ rules });
    } catch (error) {
        console.error('Get statutory rules error:', error);
        res.status(500).json({ error: 'Error fetching statutory rules' });
    }
};

/**
 * 13. Update Statutory Rule (Enhanced to support JSON configuration)
 */
const updateStatutoryRule = async (req, res) => {
    try {
        const { rule_name, value, configuration, state, effective_from, description } = req.body;

        if (!rule_name) {
            return res.status(400).json({ error: 'Rule name is required' });
        }

        const updateData = {
            updated_by: req.user.id,
            updated_at: new Date()
        };

        if (value !== undefined) updateData.value = parseFloat(value);
        if (configuration !== undefined) updateData.configuration = configuration;
        if (state !== undefined) updateData.state = state;
        if (effective_from !== undefined) updateData.effective_from = new Date(effective_from);
        if (description !== undefined) updateData.description = description;

        const rule = await prisma.statutory_rules.update({
            where: { rule_name },
            data: updateData,
            include: {
                updated_by_user: {
                    select: { id: true, email: true }
                }
            }
        });

        res.json({ message: 'Rule updated successfully', rule });
    } catch (error) {
        console.error('Update statutory rule error:', error);
        if (error.code === 'P2025') {
            return res.status(404).json({ error: 'Statutory rule not found' });
        }
        res.status(500).json({ error: 'Error updating statutory rule', details: error.message });
    }
};

/**
 * 14. Create/Update Employee Payroll Profile
 */
const updateEmployeePayrollProfile = async (req, res) => {
    try {
        const { 
            employee_id,
            tax_regime,
            pf_opted_in,
            esi_applicable,
            exemptions,
            previous_employment_tds,
            effective_from
        } = req.body;

        if (!employee_id) {
            return res.status(400).json({ error: 'Employee ID is required' });
        }

        const profile = await prisma.employee_payroll_profiles.upsert({
            where: { employee_id: parseInt(employee_id) },
            update: {
                tax_regime: tax_regime || 'NEW',
                pf_opted_in: pf_opted_in !== undefined ? pf_opted_in : true,
                esi_applicable: esi_applicable !== undefined ? esi_applicable : true,
                exemptions: exemptions || {},
                previous_employment_tds: previous_employment_tds ? parseFloat(previous_employment_tds) : 0,
                effective_from: effective_from ? new Date(effective_from) : new Date(),
                updated_at: new Date()
            },
            create: {
                employee_id: parseInt(employee_id),
                tax_regime: tax_regime || 'NEW',
                pf_opted_in: pf_opted_in !== undefined ? pf_opted_in : true,
                esi_applicable: esi_applicable !== undefined ? esi_applicable : true,
                exemptions: exemptions || {},
                previous_employment_tds: previous_employment_tds ? parseFloat(previous_employment_tds) : 0,
                effective_from: effective_from ? new Date(effective_from) : new Date()
            }
        });

        res.json({ message: 'Employee payroll profile updated', profile });
    } catch (error) {
        console.error('Update employee payroll profile error:', error);
        res.status(500).json({ error: 'Error updating employee payroll profile', details: error.message });
    }
};

/**
 * 15. Get Employee Payroll Profile
 */
const getEmployeePayrollProfile = async (req, res) => {
    try {
        const { employeeId } = req.params;

        const profile = await prisma.employee_payroll_profiles.findUnique({
            where: { employee_id: parseInt(employeeId) },
            include: {
                employees: {
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        employee_code: true
                    }
                }
            }
        });

        if (!profile) {
            return res.status(404).json({ error: 'Employee payroll profile not found' });
        }

        res.json({ profile });
    } catch (error) {
        console.error('Get employee payroll profile error:', error);
        res.status(500).json({ error: 'Error fetching employee payroll profile' });
    }
};

/**
 * 16. Get Tax Summary for Form 16
 */
const getTaxSummary = async (req, res) => {
    try {
        const { employeeId, year } = req.params;
        const financialYear = year || `${new Date().getFullYear() - 1}-${new Date().getFullYear().toString().slice(-2)}`;

        // Get or create tax year summary
        let taxSummary = await prisma.tax_year_summaries.findUnique({
            where: {
                employee_id_financial_year: {
                    employee_id: parseInt(employeeId),
                    financial_year: financialYear
                }
            }
        });

        if (!taxSummary) {
            // Calculate from payslips
            const payslips = await prisma.payslips.findMany({
                where: {
                    employee_id: parseInt(employeeId),
                    payroll_runs: {
                        year: parseInt(financialYear.split('-')[0])
                    }
                },
                include: {
                    payroll_runs: true
                }
            });

            let totalGross = 0;
            let totalTDS = 0;

            payslips.forEach(p => {
                totalGross += parseFloat(p.gross_salary || 0);
                totalTDS += parseFloat(p.tds_deduction || 0);
            });

            // Create summary
            taxSummary = await prisma.tax_year_summaries.create({
                data: {
                    employee_id: parseInt(employeeId),
                    financial_year: financialYear,
                    total_gross_salary: totalGross,
                    total_tds_deducted: totalTDS
                }
            });
        }

        res.json({ taxSummary });
    } catch (error) {
        console.error('Get tax summary error:', error);
        res.status(500).json({ error: 'Error fetching tax summary' });
    }
};

module.exports = {
    runPayroll,
    submitPayroll,
    approvePayroll,
    rejectPayroll,
    lockPayroll,
    unlockPayroll,
    getPayrollRuns,
    getPayrollPreview,
    getEmployeePayslips,
    getPayslipById,
    updateSalaryStructure,
    getStatutoryRules,
    updateStatutoryRule,
    updateEmployeePayrollProfile,
    getEmployeePayrollProfile,
    getTaxSummary
};
