/**
 * Timesheet Controller
 * 
 * Handles timesheet generation from biometric sessions
 * - Daily timesheet with late detection
 * - Monthly timesheet with overtime totals
 * 
 * Separated from biometricController.js for better organization
 */

const prisma = require('../config/prisma');

// ==================== CONSTANTS ====================
const STANDARD_SHIFT_MINUTES = 8 * 60 + 45; // 8 hours 45 minutes (525 min) for OT threshold
const TIMEZONE_OFFSET_MS = (5 * 60 + 30) * 60 * 1000; // IST offset in ms

// ==================== HELPER FUNCTIONS ====================

/**
 * Get IST workday midnight in UTC
 */
const getISTWorkdayUTCMidnight = (dateUtc) => {
    const istDate = new Date(dateUtc.getTime() + TIMEZONE_OFFSET_MS);
    istDate.setUTCHours(0, 0, 0, 0);
    return new Date(istDate.getTime() - TIMEZONE_OFFSET_MS);
};

/**
 * Format date to local date string (YYYY-MM-DD)
 */
const formatLocalDate = (date) => {
    if (!date) return null;
    const localDate = new Date(date.getTime() + TIMEZONE_OFFSET_MS);
    return localDate.toISOString().split('T')[0];
};

/**
 * Format date to local time string (HH:mm:ss)
 */
const formatLocalTime = (date) => {
    if (!date) return null;
    const localDate = new Date(date.getTime() + TIMEZONE_OFFSET_MS);
    return localDate.toISOString().split('T')[1].split('.')[0];
};

/**
 * Calculate worked minutes excluding breaks
 */
const calculateWorkedMinutes = (login, logout, breaks = []) => {
    if (!logout || !login) return 0;
    
    const totalMs = new Date(logout).getTime() - new Date(login).getTime();
    let breakMs = 0;
    
    breaks.forEach(breakItem => {
        if (breakItem.start_time && breakItem.end_time) {
            breakMs += new Date(breakItem.end_time).getTime() - new Date(breakItem.start_time).getTime();
        }
    });
    
    return Math.round((totalMs - breakMs) / (1000 * 60));
};

/**
 * Parse shift time string to hours and minutes
 */
const parseShiftTime = (str) => {
    if (!str) return null;
    let s = String(str).trim().toUpperCase().replace(/\s+/g, '');
    let ampm = null;
    
    if (s.endsWith('AM') || s.endsWith('PM')) {
        ampm = s.slice(-2);
        s = s.slice(0, -2);
    }
    
    const [hh, mm] = s.split(':');
    let hours = parseInt(hh, 10);
    const minutes = mm ? parseInt(mm, 10) : 0;
    
    if (ampm === 'PM' && hours < 12) hours += 12;
    if (ampm === 'AM' && hours === 12) hours = 0;
    
    return { hours, minutes };
};

// ==================== TIMESHEET ENDPOINTS ====================

/**
 * Get daily timesheet data
 * GET /api/timesheet/daily
 */
const getDailyTimesheet = async (req, res) => {
    try {
        let { date } = req.query;
        
        if (!date) {
            date = new Date().toISOString().split('T')[0];
        }
        
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid date format. Use YYYY-MM-DD'
            });
        }
        
        const selectedDate = new Date(date);
        const startOfDay = getISTWorkdayUTCMidnight(selectedDate);
        const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000 - 1);
        
        // Role-based filtering
        let employeeFilter = {};
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp) {
                employeeFilter.employee_id = emp.id;
            }
        }
        
        const biometricData = await prisma.biometric_sessions.findMany({
            where: {
                date: { gte: startOfDay, lt: endOfDay },
                ...employeeFilter
            },
            include: {
                employees: {
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        employee_code: true,
                        biometric_id: true,
                        departments: { select: { name: true } }
                    }
                },
                breaks: true
            }
        });
        
        // Get rosters for late detection
        const employeeIds = biometricData.map(b => b.employee_id);
        const rosters = await prisma.employee_rosters.findMany({
            where: { employee_id: { in: employeeIds } },
            include: { schedules: true }
        });
        
        const rosterMap = {};
        rosters.forEach(r => {
            rosterMap[r.employee_id] = r;
        });
        
        const dayName = selectedDate.toLocaleDateString('en-US', { weekday: 'long' });
        
        const processedData = biometricData.map(entry => {
            const roster = rosterMap[entry.employee_id];
            let isLate = false;
            let lateByMinutes = 0;
            let shiftStartTime = null;
            
            if (roster && roster.schedules) {
                const schedule = roster.schedules.find(s => 
                    s.day.toLowerCase() === dayName.toLowerCase() && !s.is_week_off
                );
                
                if (schedule && schedule.shift_start && entry.login) {
                    shiftStartTime = schedule.shift_start;
                    const parsed = parseShiftTime(schedule.shift_start);
                    
                    if (parsed) {
                        const shiftStartDate = new Date(startOfDay);
                        shiftStartDate.setUTCHours(parsed.hours, parsed.minutes, 0, 0);
                        const shiftStartUTC = new Date(shiftStartDate.getTime() - TIMEZONE_OFFSET_MS);
                        
                        if (new Date(entry.login) > shiftStartUTC) {
                            isLate = true;
                            lateByMinutes = Math.floor((new Date(entry.login) - shiftStartUTC) / (1000 * 60));
                        }
                    }
                }
            }
            
            // Calculate work duration
            const totalMinutes = entry.total_worked_minutes || 
                (entry.logout ? calculateWorkedMinutes(entry.login, entry.logout, entry.breaks) : 0);
            const overtimeMinutes = entry.overtime_minutes || 0;
            
            const formatDuration = (minutes) => {
                if (!minutes || minutes <= 0) return '0h 00m';
                const hours = Math.floor(minutes / 60);
                const mins = minutes % 60;
                return `${hours}h ${mins.toString().padStart(2, '0')}m`;
            };
            
            return {
                id: entry.id,
                employee_id: entry.employee_id,
                name: entry.employees ? `${entry.employees.first_name} ${entry.employees.last_name}` : '',
                employee_code: entry.employees?.employee_code,
                biometric_id: entry.employees?.biometric_id,
                department: entry.employees?.departments?.name,
                date: formatLocalDate(entry.date),
                login_time: formatLocalTime(entry.login),
                logout_time: formatLocalTime(entry.logout),
                shift_start_time: shiftStartTime,
                total_work_duration: formatDuration(totalMinutes),
                overtime_duration: formatDuration(overtimeMinutes),
                has_overtime: overtimeMinutes > 0,
                late_login: isLate,
                late_by_minutes: lateByMinutes,
                is_overnight_shift: entry.is_overnight_shift,
                auto_closed: entry.auto_closed,
                status: entry.logout ? 'Completed' : 'Active'
            };
        });
        
        res.json({
            success: true,
            count: processedData.length,
            date: date,
            data: processedData
        });
        
    } catch (error) {
        console.error('Error in getDailyTimesheet:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get monthly timesheet data
 * GET /api/timesheet/monthly
 */
const getMonthlyTimesheet = async (req, res) => {
    try {
        let { month, year, employeeId } = req.query;
        
        const currentDate = new Date();
        if (!month) month = currentDate.getMonth() + 1;
        if (!year) year = currentDate.getFullYear();
        
        month = parseInt(month);
        year = parseInt(year);
        
        if (isNaN(month) || month < 1 || month > 12) {
            return res.status(400).json({
                success: false,
                message: 'Invalid month. Provide 1-12'
            });
        }
        
        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month, 0);
        
        const startUTC = new Date(startDate.getTime() - TIMEZONE_OFFSET_MS);
        const endUTC = new Date(endDate.getTime() + 24 * 60 * 60 * 1000 - 1 - TIMEZONE_OFFSET_MS);
        
        // Build query
        let whereClause = {
            date: { gte: startUTC, lte: endUTC }
        };
        
        // Role-based filtering
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp) {
                whereClause.employee_id = emp.id;
            }
        } else if (employeeId && employeeId !== 'all') {
            whereClause.employee_id = parseInt(employeeId);
        }
        
        const biometricData = await prisma.biometric_sessions.findMany({
            where: whereClause,
            include: {
                employees: {
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        employee_code: true,
                        biometric_id: true,
                        departments: { select: { name: true } }
                    }
                },
                breaks: true
            },
            orderBy: [{ employee_id: 'asc' }, { date: 'asc' }]
        });
        
        // Group by employee
        const employeeMonthlyData = {};
        
        biometricData.forEach(entry => {
            const empId = entry.employee_id;
            const empName = entry.employees ? `${entry.employees.first_name} ${entry.employees.last_name}` : 'Unknown';
            
            if (!employeeMonthlyData[empId]) {
                employeeMonthlyData[empId] = {
                    employee_id: empId,
                    name: empName,
                    employee_code: entry.employees?.employee_code,
                    biometric_id: entry.employees?.biometric_id,
                    department: entry.employees?.departments?.name,
                    total_days: 0,
                    present_days: 0,
                    total_work_hours: 0,
                    total_overtime_hours: 0,
                    late_days: 0,
                    overnight_shifts: 0,
                    daily_data: []
                };
            }
            
            const totalMinutes = entry.total_worked_minutes || 0;
            const overtimeMinutes = entry.overtime_minutes || 0;
            
            employeeMonthlyData[empId].total_days++;
            employeeMonthlyData[empId].present_days++;
            employeeMonthlyData[empId].total_work_hours += totalMinutes / 60;
            employeeMonthlyData[empId].total_overtime_hours += overtimeMinutes / 60;
            
            if (entry.is_overnight_shift) {
                employeeMonthlyData[empId].overnight_shifts++;
            }
            
            employeeMonthlyData[empId].daily_data.push({
                date: formatLocalDate(entry.date),
                login_time: formatLocalTime(entry.login),
                logout_time: formatLocalTime(entry.logout),
                work_hours: (totalMinutes / 60).toFixed(2),
                overtime_hours: (overtimeMinutes / 60).toFixed(2),
                status: entry.logout ? 'Completed' : 'Active'
            });
        });
        
        // Calculate averages and format
        const totalDaysInMonth = new Date(year, month, 0).getDate();
        const monthlyData = Object.values(employeeMonthlyData).map(emp => ({
            ...emp,
            absent_days: totalDaysInMonth - emp.present_days,
            average_work_hours: emp.present_days > 0 ? (emp.total_work_hours / emp.present_days).toFixed(2) : 0,
            attendance_percentage: ((emp.present_days / totalDaysInMonth) * 100).toFixed(1),
            total_work_hours: emp.total_work_hours.toFixed(2),
            total_overtime_hours: emp.total_overtime_hours.toFixed(2)
        }));
        
        monthlyData.sort((a, b) => a.name.localeCompare(b.name));
        
        res.json({
            success: true,
            count: monthlyData.length,
            month: month,
            year: year,
            month_name: new Date(year, month - 1).toLocaleString('default', { month: 'long' }),
            total_days_in_month: totalDaysInMonth,
            data: monthlyData
        });
        
    } catch (error) {
        console.error('Error in getMonthlyTimesheet:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ==================== EXPORTS ====================

module.exports = {
    getDailyTimesheet,
    getMonthlyTimesheet
};

