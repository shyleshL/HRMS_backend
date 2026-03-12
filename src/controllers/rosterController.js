/**
 * Roster Controller
 * 
 * Handles employee roster and schedule management
 * - CRUD operations for rosters
 * - Roster upload functionality
 * - Schedule management
 * 
 * Separated from biometricController.js for better organization
 * Matches backend/src/controllers/roster.controller.js structure
 */

const prisma = require('../config/prisma');
const XLSX = require('xlsx');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// ==================== ROSTER ENDPOINTS ====================

/**
 * Get all rosters
 * GET /api/roster
 */
const getAllItems = async (req, res) => {
    try {
        const { $skip = 0, $top = 10, $orderby = 'name asc', employee_id } = req.query;

        const skip = parseInt($skip, 10) || 0;
        const limit = parseInt($top, 10) || 10;
        const [sortBy, sortOrder] = $orderby.split(' ');

        const where = {};
        if (employee_id && employee_id !== 'all') {
            where.employee_id = parseInt(employee_id, 10);
        }

        const rosters = await prisma.employee_rosters.findMany({
            where,
            skip,
            take: limit,
            include: {
                employees: {
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        employee_code: true
                    }
                },
                schedules: true
            },
            orderBy: { [sortBy || 'name']: sortOrder === 'desc' ? 'desc' : 'asc' }
        });

        const total = await prisma.employee_rosters.count({ where });

        res.json({
            success: true,
            count: total,
            data: rosters
        });

    } catch (error) {
        console.error('Error getting rosters:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get roster by ID
 * GET /api/roster/:id
 */
const getItemById = async (req, res) => {
    try {
        const { id } = req.params;

        const roster = await prisma.employee_rosters.findUnique({
            where: { id: parseInt(id) },
            include: {
                employees: {
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        employee_code: true
                    }
                },
                schedules: true
            }
        });

        if (!roster) {
            return res.status(404).json({ success: false, error: 'Roster not found' });
        }

        res.json({ success: true, data: roster });

    } catch (error) {
        console.error('Error getting roster:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Create a new roster
 * POST /api/roster
 */
const createItem = async (req, res) => {
    try {
        const { employee_id, name, pseudo_name, department, schedules } = req.body;

        if (!employee_id || !name) {
            return res.status(400).json({
                success: false,
                error: 'Employee ID and name are required'
            });
        }

        // Check if roster already exists for employee
        let roster = await prisma.employee_rosters.findFirst({
            where: { employee_id: parseInt(employee_id) }
        });

        if (roster) {
            // If roster exists, just add/update schedules
            if (schedules && schedules.length > 0) {
                for (const s of schedules) {
                    const scheduleDate = s.date ? new Date(s.date) : null;
                    if (scheduleDate) {
                        // Check if schedule exists for this date
                        const existingSchedule = await prisma.roster_schedules.findFirst({
                            where: {
                                roster_id: roster.id,
                                date: scheduleDate
                            }
                        });

                        if (existingSchedule) {
                            await prisma.roster_schedules.update({
                                where: { id: existingSchedule.id },
                                data: {
                                    day: s.day,
                                    shift_start: s.shift_start,
                                    shift_end: s.shift_end,
                                    is_week_off: s.is_week_off || false
                                }
                            });
                        } else {
                            await prisma.roster_schedules.create({
                                data: {
                                    roster_id: roster.id,
                                    day: s.day,
                                    date: scheduleDate,
                                    shift_start: s.shift_start,
                                    shift_end: s.shift_end,
                                    is_week_off: s.is_week_off || false
                                }
                            });
                        }
                    }
                }
            }

            // Re-fetch with schedules
            roster = await prisma.employee_rosters.findUnique({
                where: { id: roster.id },
                include: { schedules: true }
            });
        } else {
            // Create new roster
            roster = await prisma.employee_rosters.create({
                data: {
                    employee_id: parseInt(employee_id),
                    name,
                    pseudo_name,
                    department,
                    schedules: schedules ? {
                        create: schedules.map(s => ({
                            day: s.day,
                            date: s.date ? new Date(s.date) : null,
                            shift_start: s.shift_start,
                            shift_end: s.shift_end,
                            is_week_off: s.is_week_off || false
                        }))
                    } : undefined
                },
                include: { schedules: true }
            });
        }

        res.status(201).json({
            success: true,
            message: 'Roster created successfully',
            data: roster
        });

    } catch (error) {
        console.error('Error creating roster:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Update a roster
 * PUT /api/roster/:id
 */
const updateItemById = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, pseudo_name, department, is_active, schedules } = req.body;

        const existingRoster = await prisma.employee_rosters.findUnique({
            where: { id: parseInt(id) }
        });

        if (!existingRoster) {
            return res.status(404).json({ success: false, error: 'Roster not found' });
        }

        // Update roster
        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (pseudo_name !== undefined) updateData.pseudo_name = pseudo_name;
        if (department !== undefined) updateData.department = department;
        if (is_active !== undefined) updateData.is_active = is_active;
        updateData.updated_at = new Date();

        // If schedules provided, delete old and create new
        if (schedules) {
            await prisma.roster_schedules.deleteMany({
                where: { roster_id: parseInt(id) }
            });

            await prisma.roster_schedules.createMany({
                data: schedules.map(s => ({
                    roster_id: parseInt(id),
                    day: s.day,
                    date: s.date ? new Date(s.date) : null,
                    shift_start: s.shift_start,
                    shift_end: s.shift_end,
                    is_week_off: s.is_week_off || false
                }))
            });
        }

        const updatedRoster = await prisma.employee_rosters.update({
            where: { id: parseInt(id) },
            data: updateData,
            include: { schedules: true }
        });

        res.json({
            success: true,
            message: 'Roster updated successfully',
            data: updatedRoster
        });

    } catch (error) {
        console.error('Error updating roster:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Delete a roster
 * DELETE /api/roster/:id
 */
const deleteItemById = async (req, res) => {
    try {
        const { id } = req.params;

        await prisma.employee_rosters.delete({
            where: { id: parseInt(id) }
        });

        res.json({
            success: true,
            message: 'Roster deleted successfully'
        });

    } catch (error) {
        if (error.code === 'P2025') {
            return res.status(404).json({ success: false, error: 'Roster not found' });
        }
        console.error('Error deleting roster:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Bulk create rosters
 * POST /api/roster/bulk
 */
const bulkCreateItems = async (req, res) => {
    try {
        const rostersData = req.body;

        if (!Array.isArray(rostersData) || rostersData.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Request body must be a non-empty array of rosters'
            });
        }

        const results = [];
        const errors = [];

        for (const rosterData of rostersData) {
            try {
                const { employee_id, name, pseudo_name, department, schedules } = rosterData;

                if (!employee_id || !name) {
                    errors.push({ data: rosterData, error: 'Employee ID and name are required' });
                    continue;
                }

                // Check if roster already exists
                let roster = await prisma.employee_rosters.findFirst({
                    where: { employee_id: parseInt(employee_id) }
                });

                if (roster) {
                    // Update existing roster
                    if (schedules && schedules.length > 0) {
                        for (const s of schedules) {
                            const scheduleDate = s.date ? new Date(s.date) : null;
                            if (scheduleDate) {
                                const existingSchedule = await prisma.roster_schedules.findFirst({
                                    where: { roster_id: roster.id, date: scheduleDate }
                                });

                                if (existingSchedule) {
                                    await prisma.roster_schedules.update({
                                        where: { id: existingSchedule.id },
                                        data: {
                                            day: s.day,
                                            shift_start: s.shift_start,
                                            shift_end: s.shift_end,
                                            is_week_off: s.is_week_off || false
                                        }
                                    });
                                } else {
                                    await prisma.roster_schedules.create({
                                        data: {
                                            roster_id: roster.id,
                                            day: s.day,
                                            date: scheduleDate,
                                            shift_start: s.shift_start,
                                            shift_end: s.shift_end,
                                            is_week_off: s.is_week_off || false
                                        }
                                    });
                                }
                            }
                        }
                    }

                    const updatedRoster = await prisma.employee_rosters.findUnique({
                        where: { id: roster.id },
                        include: { schedules: true }
                    });
                    results.push(updatedRoster);
                } else {
                    // Create new roster
                    const newRoster = await prisma.employee_rosters.create({
                        data: {
                            employee_id: parseInt(employee_id),
                            name,
                            pseudo_name,
                            department,
                            schedules: schedules ? {
                                create: schedules.map(s => ({
                                    day: s.day,
                                    date: s.date ? new Date(s.date) : null,
                                    shift_start: s.shift_start,
                                    shift_end: s.shift_end,
                                    is_week_off: s.is_week_off || false
                                }))
                            } : undefined
                        },
                        include: { schedules: true }
                    });
                    results.push(newRoster);
                }
            } catch (err) {
                errors.push({ data: rosterData, error: err.message });
            }
        }

        res.status(201).json({
            success: true,
            message: `Created ${results.length} rosters, ${errors.length} failed`,
            data: results,
            errors: errors
        });

    } catch (error) {
        console.error('Error bulk creating rosters:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Bulk update rosters
 * PUT /api/roster/bulk
 */
const bulkUpdateItems = async (req, res) => {
    try {
        const rostersData = req.body;

        if (!Array.isArray(rostersData) || rostersData.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Request body must be a non-empty array of rosters'
            });
        }

        const results = [];
        const errors = [];

        for (const rosterData of rostersData) {
            try {
                const { id, name, pseudo_name, department, is_active, schedules } = rosterData;

                if (!id) {
                    errors.push({ data: rosterData, error: 'Roster ID is required' });
                    continue;
                }

                const updateData = {};
                if (name !== undefined) updateData.name = name;
                if (pseudo_name !== undefined) updateData.pseudo_name = pseudo_name;
                if (department !== undefined) updateData.department = department;
                if (is_active !== undefined) updateData.is_active = is_active;
                updateData.updated_at = new Date();

                if (schedules) {
                    await prisma.roster_schedules.deleteMany({
                        where: { roster_id: parseInt(id) }
                    });

                    await prisma.roster_schedules.createMany({
                        data: schedules.map(s => ({
                            roster_id: parseInt(id),
                            day: s.day,
                            date: s.date ? new Date(s.date) : null,
                            shift_start: s.shift_start,
                            shift_end: s.shift_end,
                            is_week_off: s.is_week_off || false
                        }))
                    });
                }

                const roster = await prisma.employee_rosters.update({
                    where: { id: parseInt(id) },
                    data: updateData,
                    include: { schedules: true }
                });

                results.push(roster);
            } catch (err) {
                errors.push({ data: rosterData, error: err.message });
            }
        }

        res.json({
            success: true,
            message: `Updated ${results.length} rosters, ${errors.length} failed`,
            data: results,
            errors: errors
        });

    } catch (error) {
        console.error('Error bulk updating rosters:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Bulk delete rosters
 * DELETE /api/roster/bulk
 */
const bulkDeleteItems = async (req, res) => {
    try {
        const { ids } = req.body;

        if (!Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Request body must contain a non-empty array of ids'
            });
        }

        const result = await prisma.employee_rosters.deleteMany({
            where: { id: { in: ids.map(id => parseInt(id)) } }
        });

        res.json({
            success: true,
            message: `Deleted ${result.count} rosters`,
            count: result.count
        });

    } catch (error) {
        console.error('Error bulk deleting rosters:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Add shift timing for a particular employee for a particular date
 * POST /api/roster/shift
 */
const addShift = async (req, res) => {
    try {
        const { employee_id, date, shift_start, shift_end, is_week_off } = req.body;

        if (!employee_id || !date) {
            return res.status(400).json({
                success: false,
                error: 'Employee ID and date are required'
            });
        }

        // Verify employee exists
        const employee = await prisma.employees.findUnique({
            where: { id: parseInt(employee_id) },
            select: { id: true, first_name: true, last_name: true, employee_code: true }
        });

        if (!employee) {
            return res.status(404).json({
                success: false,
                error: 'Employee not found'
            });
        }

        // Get or create roster for employee
        let roster = await prisma.employee_rosters.findFirst({
            where: { employee_id: parseInt(employee_id) }
        });

        if (!roster) {
            // Create roster if it doesn't exist
            roster = await prisma.employee_rosters.create({
                data: {
                    employee_id: parseInt(employee_id),
                    name: `${employee.first_name} ${employee.last_name}`,
                    pseudo_name: employee.employee_code
                }
            });
        }

        // Check if schedule already exists for this date
        const existingSchedule = await prisma.roster_schedules.findFirst({
            where: {
                roster_id: roster.id,
                date: new Date(date)
            }
        });

        if (existingSchedule) {
            // Update existing schedule
            const updatedSchedule = await prisma.roster_schedules.update({
                where: { id: existingSchedule.id },
                data: {
                    day: new Date(date).toLocaleDateString('en-US', { weekday: 'long' }),
                    shift_start: shift_start || null,
                    shift_end: shift_end || null,
                    is_week_off: is_week_off || false
                }
            });

            return res.json({
                success: true,
                message: 'Shift updated successfully',
                data: updatedSchedule
            });
        }

        // Create new schedule
        const schedule = await prisma.roster_schedules.create({
            data: {
                roster_id: roster.id,
                day: new Date(date).toLocaleDateString('en-US', { weekday: 'long' }),
                date: new Date(date),
                shift_start: shift_start || null,
                shift_end: shift_end || null,
                is_week_off: is_week_off || false
            }
        });

        res.status(201).json({
            success: true,
            message: 'Shift added successfully',
            data: schedule
        });

    } catch (error) {
        console.error('Error adding shift:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Repeat shift timings for a period (1 week, 1 month, or 3 months)
 * POST /api/roster/repeat-shift
 */
const repeatShift = async (req, res) => {
    try {
        const { employee_id, start_date, shift_start, shift_end, is_week_off, duration } = req.body;

        if (!employee_id || !start_date || !duration) {
            return res.status(400).json({
                success: false,
                error: 'Employee ID, start date, and duration are required'
            });
        }

        // Validate duration
        const validDurations = ['1 week', '1 month', '3 months'];
        if (!validDurations.includes(duration)) {
            return res.status(400).json({
                success: false,
                error: 'Duration must be one of: 1 week, 1 month, 3 months'
            });
        }

        // Verify employee exists
        const employee = await prisma.employees.findUnique({
            where: { id: parseInt(employee_id) },
            select: { id: true, first_name: true, last_name: true, employee_code: true }
        });

        if (!employee) {
            return res.status(404).json({
                success: false,
                error: 'Employee not found'
            });
        }

        // Get or create roster for employee
        let roster = await prisma.employee_rosters.findFirst({
            where: { employee_id: parseInt(employee_id) }
        });

        if (!roster) {
            roster = await prisma.employee_rosters.create({
                data: {
                    employee_id: parseInt(employee_id),
                    name: `${employee.first_name} ${employee.last_name}`,
                    pseudo_name: employee.employee_code
                }
            });
        }

        // Calculate end date based on duration
        const startDate = new Date(start_date);
        let endDate = new Date(startDate);

        switch (duration) {
            case '1 week':
                endDate.setDate(startDate.getDate() + 6);
                break;
            case '1 month':
                endDate.setMonth(startDate.getMonth() + 1);
                endDate.setDate(endDate.getDate() - 1);
                break;
            case '3 months':
                endDate.setMonth(startDate.getMonth() + 3);
                endDate.setDate(endDate.getDate() - 1);
                break;
        }

        // Generate schedules for each date in the range
        const schedules = [];
        const currentDate = new Date(startDate);

        while (currentDate <= endDate) {
            const dayName = currentDate.toLocaleDateString('en-US', { weekday: 'long' });
            const dateStr = currentDate.toISOString().split('T')[0];

            schedules.push({
                roster_id: roster.id,
                day: dayName,
                date: new Date(currentDate),
                shift_start: is_week_off ? null : (shift_start || null),
                shift_end: is_week_off ? null : (shift_end || null),
                is_week_off: is_week_off || false
            });

            currentDate.setDate(currentDate.getDate() + 1);
        }

        // Delete existing schedules for this date range
        await prisma.roster_schedules.deleteMany({
            where: {
                roster_id: roster.id,
                date: {
                    gte: startDate,
                    lte: endDate
                }
            }
        });

        // Create new schedules
        const createdSchedules = await prisma.roster_schedules.createMany({
            data: schedules
        });

        res.status(201).json({
            success: true,
            message: `Shift repeated successfully for ${duration}`,
            data: {
                employee_id: parseInt(employee_id),
                start_date: startDate.toISOString().split('T')[0],
                end_date: endDate.toISOString().split('T')[0],
                duration,
                schedules_created: createdSchedules.count
            }
        });

    } catch (error) {
        console.error('Error repeating shift:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Get roster by employee ID
 * GET /api/roster/employee/:employee_id
 */
const getRosterByEmployeeId = async (req, res) => {
    try {
        const { employee_id } = req.params;
        const { start_date, end_date } = req.query;

        if (employee_id === 'all') {
            const schedules = await prisma.roster_schedules.findMany({
                where: start_date || end_date ? {
                    date: {
                        ...(start_date ? { gte: new Date(start_date) } : {}),
                        ...(end_date ? { lte: new Date(end_date) } : {})
                    }
                } : undefined,
                include: {
                    roster: {
                        include: {
                            employees: {
                                select: {
                                    first_name: true,
                                    last_name: true,
                                    employee_code: true
                                }
                            }
                        }
                    }
                },
                orderBy: { date: 'asc' }
            });

            // Format to match the expected structure
            const formattedSchedules = schedules.map(s => ({
                ...s,
                employee_name: `${s.roster.employees.first_name} ${s.roster.employees.last_name}`,
                employee_code: s.roster.employees.employee_code
            }));

            return res.json({
                success: true,
                data: {
                    schedules: formattedSchedules
                }
            });
        }

        const roster = await prisma.employee_rosters.findFirst({
            where: { employee_id: parseInt(employee_id) },
            include: {
                employees: {
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        employee_code: true
                    }
                },
                schedules: {
                    where: start_date || end_date ? {
                        date: {
                            ...(start_date ? { gte: new Date(start_date) } : {}),
                            ...(end_date ? { lte: new Date(end_date) } : {})
                        }
                    } : undefined,
                    orderBy: {
                        date: 'asc'
                    }
                }
            }
        });

        if (!roster) {
            return res.status(404).json({ success: false, error: 'Roster not found for this employee' });
        }

        res.json({ success: true, data: roster });

    } catch (error) {
        console.error('Error getting roster by employee ID:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Update a specific schedule entry
 * PUT /api/roster/schedule/:schedule_id
 */
const updateSchedule = async (req, res) => {
    try {
        const { schedule_id } = req.params;
        const { date, shift_start, shift_end, is_week_off } = req.body;

        const existingSchedule = await prisma.roster_schedules.findUnique({
            where: { id: parseInt(schedule_id) }
        });

        if (!existingSchedule) {
            return res.status(404).json({ success: false, error: 'Schedule not found' });
        }

        const updateData = {};
        if (date !== undefined) {
            updateData.date = new Date(date);
            updateData.day = new Date(date).toLocaleDateString('en-US', { weekday: 'long' });
        }
        if (shift_start !== undefined) updateData.shift_start = shift_start;
        if (shift_end !== undefined) updateData.shift_end = shift_end;
        if (is_week_off !== undefined) updateData.is_week_off = is_week_off;

        const updatedSchedule = await prisma.roster_schedules.update({
            where: { id: parseInt(schedule_id) },
            data: updateData
        });

        res.json({
            success: true,
            message: 'Schedule updated successfully',
            data: updatedSchedule
        });

    } catch (error) {
        console.error('Error updating schedule:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Delete a specific schedule entry
 * DELETE /api/roster/schedule/:schedule_id
 */
const deleteSchedule = async (req, res) => {
    try {
        const { schedule_id } = req.params;

        await prisma.roster_schedules.delete({
            where: { id: parseInt(schedule_id) }
        });

        res.json({
            success: true,
            message: 'Schedule deleted successfully'
        });

    } catch (error) {
        if (error.code === 'P2025') {
            return res.status(404).json({ success: false, error: 'Schedule not found' });
        }
        console.error('Error deleting schedule:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Configure multer for Excel file upload
 */
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, '..', '..', 'uploads', 'roster');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'roster-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    fileFilter: (req, file, cb) => {
        const allowedMimes = [
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-excel',
            'text/csv'
        ];
        if (allowedMimes.includes(file.mimetype) ||
            file.originalname.endsWith('.xlsx') ||
            file.originalname.endsWith('.xls') ||
            file.originalname.endsWith('.csv')) {
            cb(null, true);
        } else {
            cb(new Error('Only Excel files (.xlsx, .xls) and CSV files are allowed'));
        }
    },
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

/**
 * Upload roster from Excel file
 * POST /api/roster/upload-excel
 */
const uploadRosterExcel = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                error: 'Excel file is required'
            });
        }

        const { duration, start_date } = req.body;

        if (!duration || !start_date) {
            return res.status(400).json({
                success: false,
                error: 'Duration and start_date are required'
            });
        }

        // Validate duration
        const validDurations = ['1 week', '1 month', '3 months'];
        if (!validDurations.includes(duration)) {
            return res.status(400).json({
                success: false,
                error: 'Duration must be one of: 1 week, 1 month, 3 months'
            });
        }

        // Read Excel file
        const workbook = XLSX.readFile(req.file.path);
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const data = XLSX.utils.sheet_to_json(worksheet);

        if (!data || data.length === 0) {
            // Clean up uploaded file
            fs.unlinkSync(req.file.path);
            return res.status(400).json({
                success: false,
                error: 'Excel file is empty or invalid'
            });
        }

        // Calculate end date based on duration
        const startDate = new Date(start_date);
        let endDate = new Date(startDate);

        switch (duration) {
            case '1 week':
                endDate.setDate(startDate.getDate() + 6);
                break;
            case '1 month':
                endDate.setMonth(startDate.getMonth() + 1);
                endDate.setDate(endDate.getDate() - 1);
                break;
            case '3 months':
                endDate.setMonth(startDate.getMonth() + 3);
                endDate.setDate(endDate.getDate() - 1);
                break;
        }

        const results = [];
        const errors = [];

        // Process each row in the Excel file
        for (let i = 0; i < data.length; i++) {
            const row = data[i];
            try {
                // Try to find employee_id in various possible column names
                let employeeId = row.employee_id || row['Employee ID'] || row['Employee_ID'] ||
                    row.employeeId || row['employee id'] || row['Employee Id'];

                // If not found, try employee_code
                if (!employeeId) {
                    const employeeCode = row.employee_code || row['Employee Code'] ||
                        row['Employee_Code'] || row.employeeCode ||
                        row['employee code'] || row['Employee Code'];

                    if (employeeCode) {
                        const employee = await prisma.employees.findUnique({
                            where: { employee_code: String(employeeCode) },
                            select: { id: true }
                        });
                        if (employee) {
                            employeeId = employee.id;
                        }
                    }
                }

                if (!employeeId) {
                    errors.push({
                        row: i + 2,
                        data: row,
                        error: 'Employee ID or Employee Code not found in row'
                    });
                    continue;
                }

                // Verify employee exists
                const employee = await prisma.employees.findUnique({
                    where: { id: parseInt(employeeId) },
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        employee_code: true
                    }
                });

                if (!employee) {
                    errors.push({
                        row: i + 2,
                        data: row,
                        error: `Employee with ID ${employeeId} not found`
                    });
                    continue;
                }

                // Get or create roster for employee
                let roster = await prisma.employee_rosters.findFirst({
                    where: { employee_id: parseInt(employeeId) }
                });

                if (!roster) {
                    roster = await prisma.employee_rosters.create({
                        data: {
                            employee_id: parseInt(employeeId),
                            name: `${employee.first_name} ${employee.last_name}`,
                            pseudo_name: employee.employee_code
                        }
                    });
                }

                // Extract shift information from row
                // Try various column name formats
                const shiftStart = row.shift_start || row['Shift Start'] || row['Shift_Start'] ||
                    row.shiftStart || row['shift start'] || row['Shift Start Time'];
                const shiftEnd = row.shift_end || row['Shift End'] || row['Shift_End'] ||
                    row.shiftEnd || row['shift end'] || row['Shift End Time'];
                const isWeekOff = row.is_week_off || row['Week Off'] || row['Week_Off'] ||
                    row.weekOff || row['week off'] || row['Is Week Off'];

                // Check if there's a specific date column
                const rowDate = row.date || row['Date'] || row['DATE'] || row.Date;

                // Generate schedules
                const schedules = [];
                const currentDate = new Date(startDate);

                while (currentDate <= endDate) {
                    // If row has a specific date, only process that date
                    if (rowDate) {
                        const rowDateObj = new Date(rowDate);
                        if (rowDateObj.toISOString().split('T')[0] !== currentDate.toISOString().split('T')[0]) {
                            currentDate.setDate(currentDate.getDate() + 1);
                            continue;
                        }
                    }

                    const dayName = currentDate.toLocaleDateString('en-US', { weekday: 'long' });
                    const isWeekOffValue = isWeekOff === true || isWeekOff === 'true' ||
                        isWeekOff === 'Yes' || isWeekOff === 'yes' ||
                        isWeekOff === 1 || isWeekOff === '1';

                    schedules.push({
                        roster_id: roster.id,
                        day: dayName,
                        date: new Date(currentDate),
                        shift_start: isWeekOffValue ? null : (shiftStart || null),
                        shift_end: isWeekOffValue ? null : (shiftEnd || null),
                        is_week_off: isWeekOffValue || false
                    });

                    // If row has a specific date, break after processing it
                    if (rowDate) {
                        break;
                    }

                    currentDate.setDate(currentDate.getDate() + 1);
                }

                // Delete existing schedules for this date range (or specific date if provided)
                const deleteWhere = {
                    roster_id: roster.id,
                    date: rowDate ? new Date(rowDate) : {
                        gte: startDate,
                        lte: endDate
                    }
                };

                await prisma.roster_schedules.deleteMany({
                    where: deleteWhere
                });

                // Create new schedules
                if (schedules.length > 0) {
                    await prisma.roster_schedules.createMany({
                        data: schedules
                    });
                }

                results.push({
                    employee_id: parseInt(employeeId),
                    employee_name: `${employee.first_name} ${employee.last_name}`,
                    schedules_created: schedules.length
                });

            } catch (err) {
                errors.push({
                    row: i + 2,
                    data: row,
                    error: err.message
                });
            }
        }

        // Clean up uploaded file
        fs.unlinkSync(req.file.path);

        res.status(201).json({
            success: true,
            message: `Processed ${results.length} employees, ${errors.length} failed`,
            data: {
                duration,
                start_date: startDate.toISOString().split('T')[0],
                end_date: endDate.toISOString().split('T')[0],
                results,
                errors
            }
        });

    } catch (error) {
        // Clean up uploaded file in case of error
        if (req.file && req.file.path) {
            try {
                fs.unlinkSync(req.file.path);
            } catch (unlinkError) {
                console.error('Error deleting uploaded file:', unlinkError);
            }
        }
        console.error('Error uploading roster Excel:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Upload roster (matching backend/roster.controller.js uploadRoster)
 * POST /api/roster/roster
 */
const uploadRoster = async (req, res) => {
    try {
        const { startDate, endDate, roster } = req.body;

        // Validate input
        if (!startDate || !endDate || !roster || !Array.isArray(roster)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid roster data format. Required: startDate, endDate, and roster array.'
            });
        }

        const results = [];
        const errors = [];

        for (const rosterItem of roster) {
            try {
                const { employee_id, name, pseudo_name, department, schedules } = rosterItem;

                if (!employee_id || !name) {
                    errors.push({ data: rosterItem, error: 'Employee ID and name are required' });
                    continue;
                }

                // Check if roster already exists for employee
                const existing = await prisma.employee_rosters.findFirst({
                    where: { employee_id: parseInt(employee_id) }
                });

                if (existing) {
                    // Update existing roster
                    if (schedules) {
                        await prisma.roster_schedules.deleteMany({
                            where: { roster_id: existing.id }
                        });

                        await prisma.roster_schedules.createMany({
                            data: schedules.map(s => ({
                                roster_id: existing.id,
                                day: s.day,
                                date: s.date ? new Date(s.date) : null,
                                shift_start: s.shift_start,
                                shift_end: s.shift_end,
                                is_week_off: s.is_week_off || false
                            }))
                        });
                    }

                    const updatedRoster = await prisma.employee_rosters.update({
                        where: { id: existing.id },
                        data: {
                            name,
                            pseudo_name,
                            department,
                            updated_at: new Date()
                        },
                        include: { schedules: true }
                    });

                    results.push({ action: 'updated', data: updatedRoster });
                } else {
                    // Create new roster
                    const newRoster = await prisma.employee_rosters.create({
                        data: {
                            employee_id: parseInt(employee_id),
                            name,
                            pseudo_name,
                            department,
                            schedules: schedules ? {
                                create: schedules.map(s => ({
                                    day: s.day,
                                    date: s.date ? new Date(s.date) : null,
                                    shift_start: s.shift_start,
                                    shift_end: s.shift_end,
                                    is_week_off: s.is_week_off || false
                                }))
                            } : undefined
                        },
                        include: { schedules: true }
                    });

                    results.push({ action: 'created', data: newRoster });
                }
            } catch (err) {
                errors.push({ data: rosterItem, error: err.message });
            }
        }

        res.status(201).json({
            success: true,
            message: `Processed ${results.length} rosters, ${errors.length} failed`,
            startDate,
            endDate,
            data: results,
            errors: errors
        });

    } catch (error) {
        console.error('Error uploading roster:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ==================== EXPORTS ====================

module.exports = {
    getAllItems,
    getItemById,
    createItem,
    updateItemById,
    deleteItemById,
    bulkCreateItems,
    bulkUpdateItems,
    bulkDeleteItems,
    uploadRoster,
    addShift,
    repeatShift,
    getRosterByEmployeeId,
    updateSchedule,
    deleteSchedule,
    uploadRosterExcel,
    uploadExcelMiddleware: upload.single('file')
};

