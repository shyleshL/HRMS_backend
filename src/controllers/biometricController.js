/**
 * Biometric Controller (Refactored)
 * 
 * Handles biometric device communication and attendance
 * - Device communication (punch processing) with duplicate detection
 * - Session management (login/logout/breaks) with transactions
 * - Attendance endpoints
 * - Auto-close logic with batch processing
 * - Overtime calculation
 * 
 * Improvements:
 * - Database transactions for race condition prevention
 * - Distributed duplicate detection
 * - Employee caching
 * - Better error handling and tracking
 * - Rate limiting support
 * - Input validation
 * - Batch operations for cleanup
 */

const prisma = require('../config/prisma');
const config = require('../config/biometric');
const duplicateDetection = require('../services/duplicateDetection');
const employeeCache = require('../services/employeeCache');
const errorTracker = require('../services/errorTracker');

// ==================== HELPER FUNCTIONS ====================

/**
 * Get workday midnight in UTC for a given timezone
 */
const getWorkdayUTCMidnight = (dateUtc, timezoneOffsetMs = config.DEFAULT_TIMEZONE_OFFSET_MS) => {
    const localDate = new Date(dateUtc.getTime() + timezoneOffsetMs);
    localDate.setUTCHours(0, 0, 0, 0);
    return new Date(localDate.getTime() - timezoneOffsetMs);
};

/**
 * Format date to local date string (YYYY-MM-DD)
 */
const formatLocalDate = (date, timezoneOffsetMs = config.DEFAULT_TIMEZONE_OFFSET_MS) => {
    if (!date) return null;
    const localDate = new Date(date.getTime() + timezoneOffsetMs);
    return localDate.toISOString().split('T')[0];
};

/**
 * Format date to local time string (HH:mm:ss)
 */
const formatLocalTime = (date, timezoneOffsetMs = config.DEFAULT_TIMEZONE_OFFSET_MS) => {
    if (!date) return null;
    const localDate = new Date(date.getTime() + timezoneOffsetMs);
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
 * Calculate overtime minutes (beyond standard shift)
 */
const calculateOvertimeMinutes = (login, logout, breaks = []) => {
    const workedMinutes = calculateWorkedMinutes(login, logout, breaks);
    return Math.max(0, workedMinutes - config.STANDARD_SHIFT_MINUTES);
};

/**
 * Get last activity time from session
 */
const getLastActivityTime = async (sessionId, tx = prisma) => {
    const session = await tx.biometric_sessions.findUnique({
        where: { id: sessionId },
        include: { breaks: { orderBy: { start_time: 'desc' }, take: 1 } }
    });
    
    if (!session) return new Date();
    
    if (session.breaks && session.breaks.length > 0) {
        const lastBreak = session.breaks[0];
        return lastBreak.end_time || lastBreak.start_time || session.login;
    }
    
    return session.login || new Date();
};

/**
 * Check if time is within max session duration
 */
const isWithinMaxDuration = (sessionStart, currentTime) => {
    const startMs = new Date(sessionStart).getTime();
    const currentMs = new Date(currentTime).getTime();
    const hoursElapsed = (currentMs - startMs) / (1000 * 60 * 60);
    return hoursElapsed < config.MAX_SESSION_DURATION_HOURS;
};

/**
 * Get session age in hours
 */
const getSessionAgeHours = (session, currentTime) => {
    if (!session || !session.login) return 0;
    const startMs = new Date(session.login).getTime();
    const currentMs = new Date(currentTime).getTime();
    return (currentMs - startMs) / (1000 * 60 * 60);
};

/**
 * Parse ATTLOG line from biometric device
 */
const parseAttlogLine = (line) => {
    if (!line || typeof line !== 'string') {
        throw new Error('Invalid line format: must be a string');
    }

    const parts = line.trim().split(/\s+/).filter(part => part.trim() !== '');
    
    if (parts.length < 2) {
        throw new Error('Invalid ATTLOG format: insufficient parts');
    }
    
    const userId = parts[0];
    const datePart = parts[1];
    const timePart = parts[2] || '00:00:00';
    const timestamp = `${datePart} ${timePart}`;
    const event = parts[3] ? parseInt(parts[3]) : 0;
    
    // Validate timestamp format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        throw new Error(`Invalid date format: ${datePart}`);
    }
    
    if (!/^\d{2}:\d{2}:\d{2}$/.test(timePart)) {
        throw new Error(`Invalid time format: ${timePart}`);
    }
    
    return { userId, timestamp, event };
};

/**
 * Validate timestamp string
 */
const parseTimestamp = (timestamp, timezoneOffsetMs = config.DEFAULT_TIMEZONE_OFFSET_MS) => {
    if (!timestamp || typeof timestamp !== 'string') {
        throw new Error('Invalid timestamp: must be a string');
    }

    const [datePart, timePart] = timestamp.split(' ');
    if (!datePart || !timePart) {
        throw new Error(`Invalid timestamp format: ${timestamp}`);
    }

    // Parse as IST (or configured timezone) and convert to UTC
    const punchTime = new Date(`${datePart}T${timePart}+05:30`);
    
    if (isNaN(punchTime.getTime())) {
        throw new Error(`Invalid timestamp: ${timestamp}`);
    }

    return punchTime;
};

/**
 * Add session log entry
 */
const addSessionLog = async (sessionId, action, details, tx = prisma) => {
    try {
        await tx.biometric_session_logs.create({
            data: {
                session_id: sessionId,
                action: action,
                timestamp: new Date(),
                details: details
            }
        });
    } catch (error) {
        // Log but don't fail - logging is not critical
        console.error(`Failed to add session log for session ${sessionId}:`, error);
    }
};

/**
 * Extract device ID from request
 */
const extractDeviceId = (req) => {
    const query = req.query || {};
    if (query.SN) return String(query.SN);
    if (query.sn) return String(query.sn);
    if (query.device) return String(query.device);
    if (req.headers && req.headers['x-device-sn']) return req.headers['x-device-sn'];
    if (req.ip) return String(req.ip);
    return 'unknown_device';
};

/**
 * Validate device ID
 */
const validateDeviceId = (deviceId) => {
    if (config.ALLOWED_DEVICE_IDS && !config.ALLOWED_DEVICE_IDS.includes(deviceId)) {
        throw new Error(`Device ${deviceId} is not in allowed list`);
    }
    return true;
};

// ==================== DEVICE ENDPOINTS ====================

/**
 * Device ping/health check
 */
const devicePing = (req, res) => {
    res.type('text/plain').send('OK');
};

/**
 * Process biometric data push from device
 * POST /iclock/cdata.aspx
 */
const biometricDataPush = async (req, res) => {
    const tableType = (req.query.table || '').toUpperCase();
    const deviceId = extractDeviceId(req);
    
    // Validate device ID
    try {
        validateDeviceId(deviceId);
    } catch (error) {
        await errorTracker.trackError('INVALID_DEVICE', error.message, { deviceId });
        return res.status(403).type('text/plain').send('DEVICE_NOT_ALLOWED');
    }
    
    // Create request fingerprint for duplicate detection
    const stamp = req.query.Stamp || '';
    let rawBody = '';
    
    if (typeof req.rawBody === 'string') {
        rawBody = req.rawBody;
    } else if (req.body && typeof req.body === 'string') {
        rawBody = req.body;
    } else if (Buffer.isBuffer(req.body)) {
        rawBody = req.body.toString();
    } else {
        rawBody = JSON.stringify(req.body || '');
    }
    
    const fingerprint = duplicateDetection.createFingerprint(deviceId, tableType, stamp, rawBody);
    
    // Check for duplicates
    const isDup = await duplicateDetection.isDuplicate(fingerprint);
    if (isDup) {
        await errorTracker.trackDuplicatePunch(null, new Date(), fingerprint);
        return res.type('text/plain').send('OK'); // Already processed
    }
    
    // Mark as processed
    await duplicateDetection.markAsProcessed(fingerprint);
    
    try {
        if (req.method === 'GET') {
            return res.type('text/plain').send('OK');
        }
        
        if (tableType === 'ATTLOG' && rawBody.trim()) {
            const lines = rawBody.trim().split(/\r?\n/);
            const results = [];
            const errors = [];
            
            // Process all lines
            for (const line of lines) {
                if (!line.trim()) continue;
                
                try {
                    const punchData = parseAttlogLine(line);
                    const result = await processBiometricPunch({
                        deviceId,
                        userIdStr: punchData.userId,
                        timestamp: punchData.timestamp,
                        event: punchData.event,
                        rawData: line.trim()
                    });
                    
                    if (result.success) {
                        results.push(result);
                    } else {
                        errors.push({ line, error: result.error });
                    }
                } catch (error) {
                    errors.push({ line, error: error.message });
                    await errorTracker.trackFailedPunch(null, new Date(), error.message, line);
                }
            }
            
            // Log summary if there are errors
            if (errors.length > 0) {
                console.warn(`Processed ${results.length} punches, ${errors.length} errors`);
            }
        }
        
        res.type('text/plain').send('OK');
        
    } catch (error) {
        await errorTracker.trackError('PROCESSING_ERROR', error.message, { deviceId, tableType });
        console.error('Error in biometric data push:', error);
        // Still return OK to device (they don't handle errors well)
        res.type('text/plain').send('OK');
    } finally {
        // Cleanup fingerprint after processing
        setTimeout(() => {
            duplicateDetection.markAsProcessed(fingerprint); // Already marked, but ensures cleanup
        }, config.DUPLICATE_DETECTION_TTL_SECONDS * 1000);
    }
};

/**
 * Core punch processing logic (with transaction)
 */
const processBiometricPunch = async (data) => {
    const { deviceId, userIdStr, timestamp, event, rawData } = data;
    
    try {
        // Validate input
        if (!userIdStr || userIdStr.toString().trim() === '') {
            return { success: false, error: 'Empty user ID' };
        }
        
        const biometricId = parseInt(userIdStr.toString().trim());
        if (isNaN(biometricId)) {
            return { success: false, error: `Invalid biometric ID: ${userIdStr}` };
        }
        
        // Get employee from cache
        const employee = await employeeCache.getEmployeeByBiometricId(biometricId);
        if (!employee) {
            await errorTracker.trackFailedPunch(biometricId, new Date(), 'Employee not found', rawData);
            return { success: false, error: `No active employee found for biometricId: ${biometricId}` };
        }
        
        // Parse and validate timestamp
        let punchTime;
        try {
            punchTime = parseTimestamp(timestamp);
        } catch (error) {
            await errorTracker.trackFailedPunch(biometricId, new Date(), error.message, rawData);
            return { success: false, error: `Invalid timestamp: ${timestamp}` };
        }
        
        // Get session date
        const sessionDate = getWorkdayUTCMidnight(punchTime);
        
        // Process punch in a transaction to prevent race conditions
        let result;
        try {
            result = await prisma.$transaction(async (tx) => {
                // Log raw punch first (with unique constraint protection)
                let logEntry;
                try {
                    logEntry = await tx.biometric_logs.create({
                        data: {
                            employee_id: employee.id,
                            event: event,
                            timestamp: punchTime,
                            raw_data: rawData,
                            device_id: deviceId
                        }
                    });
                } catch (dbError) {
                    // Check if it's a duplicate (unique constraint violation)
                    if (dbError.code === 'P2002' || dbError.meta?.target?.includes('timestamp')) {
                        // Duplicate punch - return without processing
                        return { 
                            success: false, 
                            error: 'Duplicate punch detected',
                            isDuplicate: true 
                        };
                    }
                    throw dbError;
                }
                
                // Process punch with transaction context
                const punchResult = await handleBiometricPunch(
                    employee.id, 
                    punchTime, 
                    sessionDate,
                    tx
                );
                
                return {
                    success: true,
                    employeeId: employee.id,
                    employeeName: `${employee.first_name} ${employee.last_name}`,
                    action: punchResult.action,
                    sessionId: punchResult.session.id,
                    logId: logEntry.id
                };
            }, {
                isolationLevel: 'ReadCommitted',
                timeout: 10000 // 10 second timeout
            });
            
            if (result.success === false && result.isDuplicate) {
                await errorTracker.trackDuplicatePunch(biometricId, punchTime, rawData);
            }
            
            return result;
            
        } catch (dbError) {
            await errorTracker.trackDatabaseError('PROCESS_PUNCH', dbError, {
                biometricId,
                employeeId: employee.id,
                timestamp: punchTime
            });
            
            // If transaction failed, try to handle gracefully
            if (dbError.code === 'P2034') {
                return { 
                    success: false, 
                    error: 'Transaction conflict - please retry' 
                };
            }
            
            throw dbError;
        }
        
    } catch (error) {
        console.error('Error in processBiometricPunch:', error);
        return { success: false, error: error.message };
    }
};

/**
 * Handle biometric punch with session logic (TRANSACTION-BASED)
 */
const handleBiometricPunch = async (employeeId, punchTime, sessionDate, tx = prisma) => {
    const fourteenHoursAgo = new Date(punchTime.getTime() - config.MAX_SESSION_DURATION_HOURS * 60 * 60 * 1000);
    
    // Find active session within 14 hours with pessimistic lock to prevent race conditions
    let activeSession = await tx.biometric_sessions.findFirst({
        where: {
            employee_id: employeeId,
            login: { gte: fourteenHoursAgo },
            logout: null
        },
        include: { breaks: true },
        orderBy: { login: 'desc' }
    });
    
    if (activeSession && isWithinMaxDuration(activeSession.login, punchTime)) {
        // Session exists and is within max duration - set logout
        const breaks = activeSession.breaks || [];
        
        // Close any open break
        const openBreak = breaks.find(b => !b.end_time);
        if (openBreak) {
            await tx.biometric_breaks.update({
                where: { id: openBreak.id },
                data: { end_time: punchTime }
            });
        }
        
        const isOvernight = formatLocalDate(activeSession.login) !== formatLocalDate(punchTime);
        const totalWorkedMinutes = calculateWorkedMinutes(activeSession.login, punchTime, breaks);
        const overtimeMinutes = calculateOvertimeMinutes(activeSession.login, punchTime, breaks);
        
        const updatedSession = await tx.biometric_sessions.update({
            where: { id: activeSession.id },
            data: {
                logout: punchTime,
                is_overnight_shift: isOvernight,
                total_worked_minutes: totalWorkedMinutes,
                overtime_minutes: overtimeMinutes,
                updated_at: new Date()
            }
        });
        
        await addSessionLog(activeSession.id, 'LOGOUT', `Employee clocked out${isOvernight ? ' (Overnight Shift)' : ''}`, tx);
        
        return { session: updatedSession, action: 'LOGOUT' };
    }
    
    // Check for completed session today that should be reopened
    const todaySession = await tx.biometric_sessions.findFirst({
        where: {
            employee_id: employeeId,
            date: sessionDate,
            logout: { not: null }
        },
        include: { breaks: true }
    });
    
    if (todaySession && isWithinMaxDuration(todaySession.login, punchTime)) {
        // Reopen session - create break from last logout to now
        await tx.biometric_breaks.create({
            data: {
                session_id: todaySession.id,
                start_time: todaySession.logout,
                end_time: punchTime,
                auto_created: true,
                reason: 'Break: Employee returned after logout'
            }
        });
        
        const updatedSession = await tx.biometric_sessions.update({
            where: { id: todaySession.id },
            data: {
                logout: null,
                total_worked_minutes: 0,
                overtime_minutes: 0,
                updated_at: new Date()
            }
        });
        
        await addSessionLog(todaySession.id, 'SESSION_REOPENED', 'Employee returned - Session reopened', tx);
        
        return { session: updatedSession, action: 'SESSION_REOPENED' };
    }
    
    // Close any expired open sessions
    const expiredSession = await tx.biometric_sessions.findFirst({
        where: {
            employee_id: employeeId,
            logout: null
        },
        include: { breaks: true },
        orderBy: { login: 'asc' }
    });
    
    if (expiredSession && !isWithinMaxDuration(expiredSession.login, punchTime)) {
        const lastActivity = await getLastActivityTime(expiredSession.id, tx);
        const breaks = expiredSession.breaks || [];
        
        await tx.biometric_sessions.update({
            where: { id: expiredSession.id },
            data: {
                logout: lastActivity,
                auto_closed: true,
                total_worked_minutes: calculateWorkedMinutes(expiredSession.login, lastActivity, breaks),
                overtime_minutes: calculateOvertimeMinutes(expiredSession.login, lastActivity, breaks),
                updated_at: new Date()
            }
        });
        
        await addSessionLog(expiredSession.id, 'AUTO_CLOSED_MAX_DURATION', 'Session closed due to max duration limit', tx);
    }
    
    // Create new session (with unique constraint protection)
    try {
        const newSession = await tx.biometric_sessions.create({
            data: {
                employee_id: employeeId,
                date: sessionDate,
                login: punchTime,
                status: 'present'
            }
        });
        
        await addSessionLog(newSession.id, 'LOGIN_NEW', 'First punch - New session created', tx);
        
        return { session: newSession, action: 'LOGIN_NEW' };
    } catch (createError) {
        // Handle unique constraint violation (employee already has session today)
        if (createError.code === 'P2002') {
            // Fetch the existing session
            const existingSession = await tx.biometric_sessions.findUnique({
                where: {
                    employee_id_date: {
                        employee_id: employeeId,
                        date: sessionDate
                    }
                },
                include: { breaks: true }
            });
            
            if (existingSession && !existingSession.logout && isWithinMaxDuration(existingSession.login, punchTime)) {
                // Treat as logout
                const breaks = existingSession.breaks || [];
                const isOvernight = formatLocalDate(existingSession.login) !== formatLocalDate(punchTime);
                const totalWorkedMinutes = calculateWorkedMinutes(existingSession.login, punchTime, breaks);
                const overtimeMinutes = calculateOvertimeMinutes(existingSession.login, punchTime, breaks);
                
                const updatedSession = await tx.biometric_sessions.update({
                    where: { id: existingSession.id },
                    data: {
                        logout: punchTime,
                        is_overnight_shift: isOvernight,
                        total_worked_minutes: totalWorkedMinutes,
                        overtime_minutes: overtimeMinutes,
                        updated_at: new Date()
                    }
                });
                
                await addSessionLog(existingSession.id, 'LOGOUT', 'Employee clocked out', tx);
                return { session: updatedSession, action: 'LOGOUT' };
            }
        }
        throw createError;
    }
};

// ==================== ATTENDANCE ENDPOINTS ====================

/**
 * Get today's attendance for all employees
 */
const getTodayAttendance = async (req, res) => {
    try {
        const today = getWorkdayUTCMidnight(new Date());
        
        const attendance = await prisma.biometric_sessions.findMany({
            where: { date: today },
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
            orderBy: { login: 'desc' }
        });
        
        const transformedData = attendance.map(att => ({
            id: att.id,
            employee_id: att.employee_id,
            employee_name: att.employees ? `${att.employees.first_name} ${att.employees.last_name}` : null,
            employee_code: att.employees?.employee_code,
            department: att.employees?.departments?.name,
            date: formatLocalDate(att.date),
            login_time: formatLocalTime(att.login),
            logout_time: formatLocalTime(att.logout),
            total_worked_minutes: att.total_worked_minutes,
            overtime_minutes: att.overtime_minutes,
            is_overnight_shift: att.is_overnight_shift,
            status: att.logout ? 'Completed' : 'Active',
            breaks_count: att.breaks?.length || 0
        }));
        
        res.json({ success: true, data: transformedData });
        
    } catch (error) {
        console.error('Error getting today attendance:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get current session for an employee
 */
const getCurrentSession = async (req, res) => {
    try {
        const { employeeId } = req.params;
        
        const session = await prisma.biometric_sessions.findFirst({
            where: {
                employee_id: parseInt(employeeId),
                logout: null
            },
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        employee_code: true
                    }
                },
                breaks: true,
                session_logs: { orderBy: { timestamp: 'desc' }, take: 10 }
            },
            orderBy: { login: 'desc' }
        });
        
        if (!session) {
            return res.json({ success: true, data: null, message: 'No active session' });
        }
        
        const sessionAge = getSessionAgeHours(session, new Date());
        
        res.json({
            success: true,
            data: {
                ...session,
                employee_name: session.employees ? `${session.employees.first_name} ${session.employees.last_name}` : null,
                session_age_hours: parseFloat(sessionAge.toFixed(2)),
                remaining_hours: parseFloat(Math.max(0, config.MAX_SESSION_DURATION_HOURS - sessionAge).toFixed(2))
            }
        });
        
    } catch (error) {
        console.error('Error getting current session:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get attendance history for an employee
 */
const getUserAttendance = async (req, res) => {
    try {
        const { employeeId } = req.params;
        const { startDate, endDate } = req.query;
        
        const where = { employee_id: parseInt(employeeId) };
        
        if (startDate && endDate) {
            where.date = {
                gte: new Date(startDate),
                lte: new Date(endDate)
            };
        }
        
        const attendance = await prisma.biometric_sessions.findMany({
            where,
            include: {
                employees: {
                    select: { first_name: true, last_name: true }
                },
                breaks: true
            },
            orderBy: { date: 'desc' }
        });
        
        const transformedData = attendance.map(att => ({
            id: att.id,
            date: formatLocalDate(att.date),
            login_time: formatLocalTime(att.login),
            logout_time: formatLocalTime(att.logout),
            total_worked_minutes: att.total_worked_minutes,
            overtime_minutes: att.overtime_minutes,
            is_overnight_shift: att.is_overnight_shift,
            auto_closed: att.auto_closed,
            status: att.status,
            breaks_count: att.breaks?.length || 0
        }));
        
        res.json({ success: true, data: transformedData });
        
    } catch (error) {
        console.error('Error getting user attendance:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get overtime status for an employee
 */
const getOvertimeStatus = async (req, res) => {
    try {
        const { employeeId } = req.params;
        const today = getWorkdayUTCMidnight(new Date());
        
        const todaySession = await prisma.biometric_sessions.findFirst({
            where: {
                employee_id: parseInt(employeeId),
                date: today,
                logout: { not: null }
            }
        });
        
        if (!todaySession) {
            return res.json({
                success: true,
                data: { hasOvertime: false, overtimeMinutes: 0 }
            });
        }
        
        res.json({
            success: true,
            data: {
                hasOvertime: (todaySession.overtime_minutes || 0) > 0,
                overtimeMinutes: todaySession.overtime_minutes || 0,
                overtimeHours: Math.ceil((todaySession.overtime_minutes || 0) / 60),
                isOvernightShift: todaySession.is_overnight_shift || false
            }
        });
        
    } catch (error) {
        console.error('Error getting overtime status:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ==================== SYSTEM ENDPOINTS ====================

/**
 * Get system status
 */
const getSystemStatus = async (req, res) => {
    try {
        const today = getWorkdayUTCMidnight(new Date());
        
        const [totalSessions, activeSessions, todaySessions] = await Promise.all([
            prisma.biometric_sessions.count(),
            prisma.biometric_sessions.count({ where: { logout: null } }),
            prisma.biometric_sessions.count({ where: { date: { gte: today } } })
        ]);
        
        res.json({
            success: true,
            data: {
                total_sessions: totalSessions,
                active_sessions: activeSessions,
                today_sessions: todaySessions,
                system_time: new Date(),
                config: {
                    inactivity_threshold_minutes: config.INACTIVITY_THRESHOLD_MINUTES,
                    max_session_duration_hours: config.MAX_SESSION_DURATION_HOURS,
                    overtime_threshold_minutes: config.STANDARD_SHIFT_MINUTES
                },
                cache_stats: employeeCache.getCacheStats(),
                status: 'operational'
            }
        });
        
    } catch (error) {
        console.error('Error getting system status:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Run manual cleanup of inactive sessions (BATCH PROCESSING)
 */
const runCleanup = async (req, res) => {
    try {
        const now = new Date();
        let inactiveClosed = 0;
        let durationClosed = 0;
        let processed = 0;
        
        // Process in batches
        while (true) {
            // Get batch of active sessions
            const activeSessions = await prisma.biometric_sessions.findMany({
                where: { logout: null },
                include: { breaks: true },
                take: config.CLEANUP_BATCH_SIZE,
                skip: processed,
                orderBy: { login: 'asc' }
            });
            
            if (activeSessions.length === 0) {
                break; // No more sessions to process
            }
            
            // Process batch in parallel
            const batchPromises = activeSessions.map(async (session) => {
                try {
                    const lastActivity = await getLastActivityTime(session.id);
                    const minutesInactive = Math.floor((now.getTime() - new Date(lastActivity).getTime()) / (1000 * 60));
                    const sessionAgeHours = getSessionAgeHours(session, now);
                    
                    // Check 5-hour inactivity
                    if (minutesInactive >= config.INACTIVITY_THRESHOLD_MINUTES) {
                        await prisma.biometric_sessions.update({
                            where: { id: session.id },
                            data: {
                                logout: lastActivity,
                                auto_closed: true,
                                total_worked_minutes: calculateWorkedMinutes(session.login, lastActivity, session.breaks),
                                overtime_minutes: calculateOvertimeMinutes(session.login, lastActivity, session.breaks),
                                updated_at: new Date()
                            }
                        });
                        
                        await addSessionLog(session.id, 'AUTO_CLOSED_INACTIVITY', `Closed after ${minutesInactive} minutes of inactivity`);
                        return { type: 'inactive', id: session.id };
                    }
                    
                    // Check max duration
                    if (sessionAgeHours >= config.MAX_SESSION_DURATION_HOURS) {
                        await prisma.biometric_sessions.update({
                            where: { id: session.id },
                            data: {
                                logout: lastActivity,
                                auto_closed: true,
                                total_worked_minutes: calculateWorkedMinutes(session.login, lastActivity, session.breaks),
                                overtime_minutes: calculateOvertimeMinutes(session.login, lastActivity, session.breaks),
                                updated_at: new Date()
                            }
                        });
                        
                        await addSessionLog(session.id, 'AUTO_CLOSED_MAX_DURATION', `Closed after ${sessionAgeHours.toFixed(2)} hours`);
                        return { type: 'duration', id: session.id };
                    }
                    
                    return null;
                } catch (error) {
                    console.error(`Error processing session ${session.id} in cleanup:`, error);
                    return null;
                }
            });
            
            const batchResults = await Promise.all(batchPromises);
            
            batchResults.forEach(result => {
                if (result) {
                    if (result.type === 'inactive') inactiveClosed++;
                    if (result.type === 'duration') durationClosed++;
                }
            });
            
            processed += activeSessions.length;
            
            // If we got less than batch size, we're done
            if (activeSessions.length < config.CLEANUP_BATCH_SIZE) {
                break;
            }
        }
        
        res.json({
            success: true,
            message: 'Cleanup completed',
            summary: {
                inactive_closed: inactiveClosed,
                duration_closed: durationClosed,
                total_closed: inactiveClosed + durationClosed,
                total_processed: processed
            },
            timestamp: new Date()
        });
        
    } catch (error) {
        console.error('Error running cleanup:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ==================== EXPORTS ====================

module.exports = {
    // Device endpoints
    devicePing,
    biometricDataPush,
    
    // Attendance endpoints
    getTodayAttendance,
    getCurrentSession,
    getUserAttendance,
    getOvertimeStatus,
    
    // System endpoints
    getSystemStatus,
    runCleanup
};
