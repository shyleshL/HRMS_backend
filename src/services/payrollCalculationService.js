/**
 * Payroll Calculation Service
 * 
 * Handles all payroll calculations including:
 * - Attendance-based pro-rata calculations
 * - Leave integration (paid/unpaid)
 * - Statutory deductions (PF, ESI, PT, TDS)
 * - All calculations are configurable from statutory_rules table
 */

const prisma = require('../config/prisma');

/**
 * Get statutory rules from database
 */
const getStatutoryRules = async () => {
    const rules = await prisma.statutory_rules.findMany({
        where: { is_active: true }
    });
    
    const rulesMap = {};
    rules.forEach(rule => {
        rulesMap[rule.rule_name] = {
            value: parseFloat(rule.value || 0),
            configuration: rule.configuration,
            rule_type: rule.rule_type,
            state: rule.state
        };
    });
    
    return rulesMap;
};

/**
 * Calculate working days for a month
 * Excludes weekends (Saturday=6, Sunday=0) and company holidays
 */
const calculateWorkingDays = async (year, month) => {
    const monthIndex = getMonthIndex(month);
    const startDate = new Date(year, monthIndex, 1);
    const endDate = new Date(year, monthIndex + 1, 0); // Last day of month
    
    // Get company holidays
    const holidays = await prisma.company_calendar.findMany({
        where: {
            date: {
                gte: startDate,
                lte: endDate
            },
            is_holiday: true
        }
    });
    
    const holidayDates = holidays.map(h => {
        const d = new Date(h.date);
        return d.getDate();
    });
    
    let workingDays = 0;
    for (let day = 1; day <= endDate.getDate(); day++) {
        const date = new Date(year, monthIndex, day);
        const dayOfWeek = date.getDay();
        // Exclude weekends (Saturday=6, Sunday=0)
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
            // Exclude holidays
            if (!holidayDates.includes(day)) {
                workingDays++;
            }
        }
    }
    
    return workingDays;
};

/**
 * Get attendance for employee for a specific month
 * Uses attendance table (check_in_time, check_out_time)
 */
const getEmployeeAttendance = async (employeeId, year, month) => {
    const monthIndex = getMonthIndex(month);
    const startDate = new Date(year, monthIndex, 1);
    const endDate = new Date(year, monthIndex + 1, 0);
    
    // Get attendance records
    const attendanceRecords = await prisma.attendance.findMany({
        where: {
            employee_id: employeeId,
            date: {
                gte: startDate,
                lte: endDate
            }
        }
    });
    
    // Present = has check_in_time or status is "Present"
    const presentDays = attendanceRecords.filter(att => 
        att.check_in_time !== null || att.status === 'Present'
    ).length;
    
    return {
        totalDays: endDate.getDate(),
        presentDays,
        attendanceRecords
    };
};

/**
 * Get leaves for employee for a specific month
 * Categorizes into paid/unpaid based on leave_policies
 */
const getEmployeeLeaves = async (employeeId, year, month) => {
    const monthIndex = getMonthIndex(month);
    const startDate = new Date(year, monthIndex, 1);
    const endDate = new Date(year, monthIndex + 1, 0);
    
    // Get all approved leaves for the month
    const leaves = await prisma.leaves.findMany({
        where: {
            employee_id: employeeId,
            status: 'APPROVED',
            OR: [
                {
                    start_date: { gte: startDate, lte: endDate }
                },
                {
                    end_date: { gte: startDate, lte: endDate }
                },
                {
                    AND: [
                        { start_date: { lte: startDate } },
                        { end_date: { gte: endDate } }
                    ]
                }
            ]
        }
    });
    
    // Get leave policies to determine paid/unpaid
    const leavePolicies = await prisma.leave_policies.findMany({
        where: { is_active: true }
    });
    
    const policyMap = {};
    leavePolicies.forEach(policy => {
        policyMap[policy.leave_type] = policy.category; // PAID, UNPAID, etc.
    });
    
    let paidLeaves = 0;
    let unpaidLeaves = 0;
    let halfDayLeaves = 0;
    
    // Calculate leaves within the month
    for (const leave of leaves) {
        const leaveStart = new Date(leave.start_date);
        const leaveEnd = new Date(leave.end_date);
        
        // Calculate overlap with the payroll month
        const actualStart = leaveStart < startDate ? startDate : leaveStart;
        const actualEnd = leaveEnd > endDate ? endDate : leaveEnd;
        
        let days = 0;
        if (leave.is_half_day) {
            days = 0.5;
            halfDayLeaves += 0.5;
        } else {
            // Calculate actual days within the month
            const diffTime = actualEnd - actualStart;
            days = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
        }
        
        const category = policyMap[leave.leave_type] || 'UNPAID';
        
        if (category === 'PAID') {
            paidLeaves += days;
        } else if (category === 'UNPAID') {
            unpaidLeaves += days;
        }
        // SPECIAL and INFORMATIONAL are typically not counted for LOP
    }
    
    return {
        paidLeaves,
        unpaidLeaves,
        halfDayLeaves,
        totalLeaves: paidLeaves + unpaidLeaves + halfDayLeaves
    };
};

/**
 * Calculate LOP (Loss of Pay) deduction
 */
const calculateLOPDeduction = (monthlyGross, workingDays, unpaidLeaves, halfDayLeaves) => {
    if (unpaidLeaves === 0 && halfDayLeaves === 0) {
        return 0;
    }
    
    const perDaySalary = monthlyGross / workingDays;
    const fullDayLOP = unpaidLeaves * perDaySalary;
    const halfDayLOP = (halfDayLeaves * perDaySalary) / 2;
    
    return Math.round(fullDayLOP + halfDayLOP);
};

/**
 * Calculate PF (Provident Fund) - Fully configurable
 */
const calculatePF = async (basicSalary, employeeProfile, rules) => {
    // Check if employee opted in
    if (employeeProfile && employeeProfile.pf_opted_in === false) {
        return { employeePF: 0, employerPF: 0 };
    }
    
    const pfEmployeeRate = rules['PF_EMPLOYEE_RATE']?.value || 0.12;
    const pfEmployerRate = rules['PF_EMPLOYER_RATE']?.value || 0.12;
    const pfWageLimit = rules['PF_WAGE_LIMIT']?.value || 15000;
    const applyOn = rules['PF_APPLY_ON']?.value || 'BASIC'; // BASIC or GROSS
    
    let pfBasis = basicSalary;
    if (applyOn === 'GROSS') {
        // If PF applies on gross, need to get gross - will be passed separately
        // For now, assuming it's on basic
        pfBasis = Math.min(basicSalary, pfWageLimit);
    } else {
        pfBasis = Math.min(basicSalary, pfWageLimit);
    }
    
    const employeePF = Math.round(pfBasis * pfEmployeeRate);
    const employerPF = Math.round(pfBasis * pfEmployerRate);
    
    return { employeePF, employerPF, pfBasis };
};

/**
 * Calculate ESI (Employee State Insurance) - Fully configurable
 */
const calculateESI = async (grossSalary, employeeProfile, rules, state) => {
    // Check if employee is applicable
    if (employeeProfile && employeeProfile.esi_applicable === false) {
        return { employeeESI: 0, employerESI: 0 };
    }
    
    const esiEmployeeRate = rules['ESI_EMPLOYEE_RATE']?.value || 0.0075;
    const esiEmployerRate = rules['ESI_EMPLOYER_RATE']?.value || 0.0325;
    const esiWageLimit = rules['ESI_WAGE_LIMIT']?.value || 21000;
    
    if (grossSalary > esiWageLimit) {
        return { employeeESI: 0, employerESI: 0 };
    }
    
    const employeeESI = Math.round(grossSalary * esiEmployeeRate);
    const employerESI = Math.round(grossSalary * esiEmployerRate);
    
    return { employeeESI, employerESI };
};

/**
 * Calculate Professional Tax - Fully configurable from statutory_rules
 * Supports state-specific slabs stored in configuration JSON
 */
const calculatePT = async (grossSalary, employeeState, rules) => {
    const ptRule = rules['PROFESSIONAL_TAX'];
    
    if (!ptRule || !ptRule.configuration) {
        // Fallback to simple calculation if not configured
        if (grossSalary > 15000) return 200;
        if (grossSalary > 10000) return 150;
        return 0;
    }
    
    const config = ptRule.configuration;
    
    // Check if state-specific rules exist
    if (config.states && employeeState && config.states[employeeState]) {
        const stateSlabs = config.states[employeeState].slabs;
        for (const slab of stateSlabs) {
            if (grossSalary >= slab.from && (slab.to === null || grossSalary <= slab.to)) {
                return slab.amount;
            }
        }
        return 0;
    }
    
    // Use default slabs if state-specific not found
    if (config.default_slabs) {
        for (const slab of config.default_slabs) {
            if (grossSalary >= slab.from && (slab.to === null || grossSalary <= slab.to)) {
                return slab.amount;
            }
        }
    }
    
    return 0;
};

/**
 * Calculate TDS (Tax Deducted at Source) - Fully configurable
 * Supports both OLD and NEW tax regimes with proper slab calculations
 */
const calculateTDS = async (grossSalary, employeeProfile, rules, financialYear = '2024-25') => {
    const taxRegime = employeeProfile?.tax_regime || 'NEW';
    const tdsRule = rules['TDS_CALCULATION'];
    
    if (!tdsRule || !tdsRule.configuration) {
        // Fallback to simple calculation
        if (grossSalary > 50000) {
            return Math.round((grossSalary - 50000) * 0.10);
        }
        return 0;
    }
    
    const config = tdsRule.configuration;
    const regimeConfig = config[taxRegime.toLowerCase()] || config.new;
    
    if (!regimeConfig) {
        return 0;
    }
    
    // Get exemptions from employee profile
    const exemptions = employeeProfile?.exemptions || {};
    const standardDeduction = regimeConfig.standard_deduction || 50000;
    const hraExemption = calculateHRAExemption(grossSalary, exemptions.hra || {});
    const section80C = Math.min(exemptions['80c'] || 0, 150000);
    const section80D = Math.min(exemptions['80d'] || 0, 25000);
    
    // Calculate taxable income
    const totalExemptions = standardDeduction + hraExemption + section80C + section80D;
    let taxableIncome = Math.max(0, grossSalary - totalExemptions);
    
    // Annual taxable income (multiply by 12)
    const annualTaxableIncome = taxableIncome * 12;
    
    // Apply tax slabs
    let annualTax = 0;
    const slabs = regimeConfig.tax_slabs || [];
    let remainingIncome = annualTaxableIncome;
    
    for (const slab of slabs) {
        if (remainingIncome <= 0) break;
        
        const slabIncome = Math.min(remainingIncome, slab.to - slab.from);
        annualTax += slabIncome * (slab.rate / 100);
        remainingIncome -= slabIncome;
    }
    
    // Monthly TDS
    const monthlyTDS = Math.round(annualTax / 12);
    
    return monthlyTDS;
};

/**
 * Calculate HRA Exemption
 */
const calculateHRAExemption = (grossSalary, hraConfig) => {
    if (!hraConfig || !hraConfig.rent_paid || !hraConfig.city_type) {
        return 0;
    }
    
    const hra = grossSalary * 0.40; // Assuming HRA is 40% of basic (should be from salary structure)
    const rentPaid = hraConfig.rent_paid;
    const cityType = hraConfig.city_type; // metro or non-metro
    
    // Minimum of:
    // 1. Actual HRA received
    // 2. Rent paid - 10% of basic salary
    // 3. 50% of basic (metro) or 40% (non-metro)
    
    const basicSalary = grossSalary * 0.40; // Approximation
    const exemption1 = hra;
    const exemption2 = Math.max(0, rentPaid - (basicSalary * 0.10));
    const exemption3 = basicSalary * (cityType === 'metro' ? 0.50 : 0.40);
    
    return Math.min(exemption1, exemption2, exemption3);
};

/**
 * Get month index from month name
 */
const getMonthIndex = (monthName) => {
    const months = {
        'january': 0, 'february': 1, 'march': 2, 'april': 3,
        'may': 4, 'june': 5, 'july': 6, 'august': 7,
        'september': 8, 'october': 9, 'november': 10, 'december': 11
    };
    return months[monthName.toLowerCase()] ?? 0;
};

/**
 * Calculate employee payroll - Main function
 */
const calculateEmployeePayroll = async (employeeId, year, month, salaryStructure, employeeProfile = null) => {
    // Get employee details for state (needed for PT calculation)
    const employee = await prisma.employees.findUnique({
        where: { id: employeeId },
        select: { state: true }
    });
    
    const employeeState = employee?.state || null;
    
    // Get statutory rules
    const rules = await getStatutoryRules();
    
    // Calculate gross salary
    const basicSalary = parseFloat(salaryStructure.basic_salary || 0);
    const hra = parseFloat(salaryStructure.hra || 0);
    const conveyance = parseFloat(salaryStructure.conveyance || 0);
    const medicalAllowance = parseFloat(salaryStructure.medical_allowance || 0);
    const specialAllowance = parseFloat(salaryStructure.special_allowance || 0);
    const monthlyGross = basicSalary + hra + conveyance + medicalAllowance + specialAllowance;
    
    // Calculate working days
    const workingDays = await calculateWorkingDays(year, month);
    
    // Get attendance
    const attendance = await getEmployeeAttendance(employeeId, year, month);
    
    // Get leaves
    const leaves = await getEmployeeLeaves(employeeId, year, month);
    
    // Calculate LOP deduction
    const lopDeduction = calculateLOPDeduction(
        monthlyGross,
        workingDays,
        leaves.unpaidLeaves,
        leaves.halfDayLeaves
    );
    
    // Adjusted gross after LOP
    const adjustedGross = monthlyGross - lopDeduction;
    
    // Calculate statutory deductions
    const pf = await calculatePF(basicSalary, employeeProfile, rules);
    const esi = await calculateESI(adjustedGross, employeeProfile, rules, employeeState);
    const pt = await calculatePT(adjustedGross, employeeState, rules);
    // TDS should be calculated on adjusted gross (actual income after LOP)
    const tds = await calculateTDS(adjustedGross, employeeProfile, rules);
    
    // Calculate totals
    const totalDeductions = pf.employeePF + esi.employeeESI + pt + tds + lopDeduction;
    const netSalary = adjustedGross - totalDeductions;
    
    // Prepare calculation details
    const calculationDetails = {
        gross_salary: monthlyGross,
        working_days,
        present_days: attendance.presentDays,
        paid_leaves: leaves.paidLeaves,
        unpaid_leaves: leaves.unpaidLeaves,
        half_day_leaves: leaves.halfDayLeaves,
        lop_deduction,
        adjusted_gross: adjustedGross,
        deductions: {
            pf: pf.employeePF,
            esi: esi.employeeESI,
            pt,
            tds,
            lop: lopDeduction
        },
        employer_contributions: {
            pf: pf.employerPF,
            esi: esi.employerESI
        }
    };
    
    return {
        basic_salary: basicSalary,
        hra,
        allowances: conveyance + medicalAllowance + specialAllowance,
        gross_salary: monthlyGross,
        adjusted_gross: adjustedGross,
        pf_deduction: pf.employeePF,
        esi_deduction: esi.employeeESI,
        pt_deduction: pt,
        tds_deduction: tds,
        lop_deduction,
        total_deductions: totalDeductions,
        net_salary: netSalary,
        total_working_days: workingDays,
        present_days: attendance.presentDays,
        absent_days: Math.max(0, workingDays - attendance.presentDays - leaves.totalLeaves),
        paid_leaves: leaves.paidLeaves,
        unpaid_leaves: leaves.unpaidLeaves,
        half_day_leaves: leaves.halfDayLeaves,
        calculation_details: calculationDetails
    };
};

module.exports = {
    calculateEmployeePayroll,
    getStatutoryRules,
    calculateWorkingDays,
    getEmployeeAttendance,
    getEmployeeLeaves,
    calculatePF,
    calculateESI,
    calculatePT,
    calculateTDS
};

