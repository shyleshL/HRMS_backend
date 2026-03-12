const prisma = require('../config/prisma');
const { isWithinRadius } = require('../utils/location');

// Get all attendance records
const getAllAttendance = async (req, res) => {
    try {
        const {
            employee_id,
            date,
            start_date,
            end_date,
            status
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

        if (date) where.date = new Date(date);
        if (status) where.status = status;

        if (start_date) {
            where.date = { ...where.date, gte: new Date(start_date) };
        }
        if (end_date) {
            where.date = { ...where.date, lte: new Date(end_date) };
        }

        const attendance = await prisma.attendance.findMany({
            where,
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        employee_code: true,
                        departments: {
                            select: { name: true }
                        }
                    }
                }
            },
            orderBy: [
                { date: 'desc' },
                { employees: { first_name: 'asc' } }
            ]
        });

        // Transform data
        const transformedAttendance = attendance.map(att => ({
            ...att,
            employee_name: att.employees ? `${att.employees.first_name} ${att.employees.last_name}` : null,
            employee_code: att.employees?.employee_code,
            department_name: att.employees?.departments?.name
        }));

        res.json({ attendance: transformedAttendance });

    } catch (error) {
        console.error('Get attendance error:', error);
        res.status(500).json({ error: 'Error fetching attendance' });
    }
};

// Get attendance by ID
const getAttendanceById = async (req, res) => {
    try {
        const { id } = req.params;

        const attendance = await prisma.attendance.findUnique({
            where: { id: parseInt(id) },
            include: {
                employees: {
                    select: {
                        first_name: true,
                        last_name: true,
                        employee_code: true,
                        departments: {
                            select: { name: true }
                        }
                    }
                }
            }
        });

        if (!attendance) {
            return res.status(404).json({ error: 'Attendance record not found' });
        }

        // Transform data
        const transformedAttendance = {
            ...attendance,
            employee_name: attendance.employees ? `${attendance.employees.first_name} ${attendance.employees.last_name}` : null,
            employee_code: attendance.employees?.employee_code,
            department_name: attendance.employees?.departments?.name
        };

        res.json({ attendance: transformedAttendance });

    } catch (error) {
        console.error('Get attendance error:', error);
        res.status(500).json({ error: 'Error fetching attendance' });
    }
};

// Clock in - Step 1: Location verification (returns face_verification_required if needed)
const clockIn = async (req, res) => {
    try {
        const { employee_id, latitude, longitude } = req.body;

        // Validate location coordinates are provided
        if (!latitude || !longitude) {
            return res.status(400).json({ 
                error: 'Location coordinates are required. Please provide latitude and longitude.' 
            });
        }

        const userLat = parseFloat(latitude);
        const userLon = parseFloat(longitude);

        // Validate coordinates are valid numbers
        if (isNaN(userLat) || isNaN(userLon)) {
            return res.status(400).json({ 
                error: 'Invalid location coordinates. Latitude and longitude must be valid numbers.' 
            });
        }

        // Validate latitude range (-90 to 90)
        if (userLat < -90 || userLat > 90) {
            return res.status(400).json({ 
                error: 'Invalid latitude. Must be between -90 and 90.' 
            });
        }

        // Validate longitude range (-180 to 180)
        if (userLon < -180 || userLon > 180) {
            return res.status(400).json({ 
                error: 'Invalid longitude. Must be between -180 and 180.' 
            });
        }

        // Get active office location configuration
        const officeLocation = await prisma.office_location_config.findFirst({
            where: { is_active: true }
        });

        if (!officeLocation) {
            return res.status(400).json({ 
                error: 'Office location is not configured. Please contact administrator.' 
            });
        }

        // Check if user is within allowed radius
        const officeLat = parseFloat(officeLocation.latitude);
        const officeLon = parseFloat(officeLocation.longitude);
        const radiusMeters = parseFloat(officeLocation.radius_meters);

        const withinRadius = isWithinRadius(
            userLat, 
            userLon, 
            officeLat, 
            officeLon, 
            radiusMeters
        );

        if (!withinRadius) {
            const distance = require('../utils/location').calculateDistance(
                userLat, 
                userLon, 
                officeLat, 
                officeLon
            );
            return res.status(403).json({ 
                error: `You are not within the allowed office location. You are ${Math.round(distance)} meters away. Required: within ${radiusMeters} meters.`,
                distance: Math.round(distance),
                required_radius: radiusMeters
            });
        }

        // For employees, use their own employee_id
        let finalEmployeeId = employee_id;
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (!emp) {
                return res.status(400).json({ error: 'Employee profile not found' });
            }
            finalEmployeeId = emp.id;
        }

        // Check if face verification is required
        const azureFaceService = require('../services/azureFaceService');
        const faceVerificationRequired = azureFaceService.isConfigured();

        if (faceVerificationRequired) {
            // Check if employee has registered face
            const employee = await prisma.employees.findUnique({
                where: { id: parseInt(finalEmployeeId) },
                select: { face_registered: true }
            });

            if (!employee || !employee.face_registered) {
                return res.status(400).json({
                    error: 'Face is not registered. Please register your face first.',
                    requires_face_registration: true
                });
            }

            // Return location verified, but require face verification
            return res.json({
                message: 'Location verified. Face verification required.',
                location_verified: true,
                face_verification_required: true,
                employee_id: finalEmployeeId
            });
        }

        // If face verification not required, proceed with clock-in
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // Check if already clocked in today
        const existing = await prisma.attendance.findFirst({
            where: {
                employee_id: parseInt(finalEmployeeId),
                date: today
            }
        });

        if (existing) {
            return res.status(400).json({
                error: 'Already clocked in today',
                attendance: existing
            });
        }

        const newAttendance = await prisma.attendance.create({
            data: {
                employee_id: parseInt(finalEmployeeId),
                date: today,
                check_in_time: new Date(),
                check_in_latitude: userLat,
                check_in_longitude: userLon,
                status: 'Present'
            }
        });

        res.status(201).json({
            message: 'Clocked in successfully',
            attendance: newAttendance
        });

    } catch (error) {
        console.error('Clock in error:', error);
        res.status(500).json({ error: 'Error clocking in' });
    }
};

// Clock in - Step 2: Final clock-in after face verification
const clockInWithFaceVerification = async (req, res) => {
    try {
        const { employee_id, latitude, longitude } = req.body;

        // For employees, use their own employee_id
        let finalEmployeeId = employee_id;
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (!emp) {
                return res.status(400).json({ error: 'Employee profile not found' });
            }
            finalEmployeeId = emp.id;
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // Check if already clocked in today
        const existing = await prisma.attendance.findFirst({
            where: {
                employee_id: parseInt(finalEmployeeId),
                date: today
            }
        });

        if (existing) {
            return res.status(400).json({
                error: 'Already clocked in today',
                attendance: existing
            });
        }

        const userLat = latitude ? parseFloat(latitude) : null;
        const userLon = longitude ? parseFloat(longitude) : null;

        const newAttendance = await prisma.attendance.create({
            data: {
                employee_id: parseInt(finalEmployeeId),
                date: today,
                check_in_time: new Date(),
                check_in_latitude: userLat,
                check_in_longitude: userLon,
                status: 'Present'
            }
        });

        res.status(201).json({
            message: 'Clocked in successfully',
            attendance: newAttendance
        });

    } catch (error) {
        console.error('Clock in with face verification error:', error);
        res.status(500).json({ error: 'Error clocking in' });
    }
};

// Clock out
const clockOut = async (req, res) => {
    try {
        const { employee_id, latitude, longitude } = req.body;

        // For employees, use their own employee_id
        let finalEmployeeId = employee_id;
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (!emp) {
                return res.status(400).json({ error: 'Employee profile not found' });
            }
            finalEmployeeId = emp.id;
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // Find today's attendance record
        const existing = await prisma.attendance.findFirst({
            where: {
                employee_id: parseInt(finalEmployeeId),
                date: today
            }
        });

        if (!existing) {
            return res.status(400).json({ error: 'No check-in record found for today' });
        }

        if (existing.check_out_time) {
            return res.status(400).json({ error: 'Already clocked out today' });
        }

        // Calculate work hours
        const checkInTime = new Date(existing.check_in_time);
        const checkOutTime = new Date();
        const workHours = ((checkOutTime - checkInTime) / (1000 * 60 * 60)).toFixed(2);

        // Prepare update data
        const updateData = {
            check_out_time: checkOutTime,
            work_hours: parseFloat(workHours),
            updated_at: new Date()
        };

        // Store location coordinates if provided
        if (latitude !== undefined && longitude !== undefined) {
            const userLat = parseFloat(latitude);
            const userLon = parseFloat(longitude);

            // Validate coordinates if provided
            if (!isNaN(userLat) && !isNaN(userLon)) {
                if (userLat >= -90 && userLat <= 90 && userLon >= -180 && userLon <= 180) {
                    updateData.check_out_latitude = userLat;
                    updateData.check_out_longitude = userLon;
                }
            }
        }

        const updatedAttendance = await prisma.attendance.update({
            where: { id: existing.id },
            data: updateData
        });

        res.json({
            message: 'Clocked out successfully',
            attendance: updatedAttendance
        });

    } catch (error) {
        console.error('Clock out error:', error);
        res.status(500).json({ error: 'Error clocking out' });
    }
};

// Mark attendance (HR/Admin only)
const markAttendance = async (req, res) => {
    try {
        const {
            employee_id,
            date,
            status,
            check_in_time,
            check_out_time,
            work_hours,
            notes
        } = req.body;

        if (!employee_id || !date || !status) {
            return res.status(400).json({ error: 'Employee ID, date, and status are required' });
        }

        const attendanceDate = new Date(date);
        attendanceDate.setHours(0, 0, 0, 0);

        // Check if already exists
        const existing = await prisma.attendance.findFirst({
            where: {
                employee_id: parseInt(employee_id),
                date: attendanceDate
            }
        });

        if (existing) {
            // Update existing record
            const updatedAttendance = await prisma.attendance.update({
                where: { id: existing.id },
                data: {
                    status,
                    check_in_time: check_in_time ? new Date(check_in_time) : null,
                    check_out_time: check_out_time ? new Date(check_out_time) : null,
                    work_hours: work_hours ? parseFloat(work_hours) : null,
                    notes,
                    updated_at: new Date()
                }
            });

            return res.json({
                message: 'Attendance updated successfully',
                attendance: updatedAttendance
            });
        }

        // Create new record
        const newAttendance = await prisma.attendance.create({
            data: {
                employee_id: parseInt(employee_id),
                date: attendanceDate,
                status,
                check_in_time: check_in_time ? new Date(check_in_time) : null,
                check_out_time: check_out_time ? new Date(check_out_time) : null,
                work_hours: work_hours ? parseFloat(work_hours) : null,
                notes
            }
        });

        res.status(201).json({
            message: 'Attendance marked successfully',
            attendance: newAttendance
        });

    } catch (error) {
        console.error('Mark attendance error:', error);
        res.status(500).json({ error: 'Error marking attendance' });
    }
};

// Update attendance
const updateAttendance = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, notes, check_in_time, check_out_time, work_hours } = req.body;

        const data = {};
        if (status) data.status = status;
        if (notes !== undefined) data.notes = notes;
        if (check_in_time !== undefined) data.check_in_time = check_in_time ? new Date(check_in_time) : null;
        if (check_out_time !== undefined) data.check_out_time = check_out_time ? new Date(check_out_time) : null;
        if (work_hours !== undefined) data.work_hours = work_hours ? parseFloat(work_hours) : null;

        if (Object.keys(data).length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        data.updated_at = new Date();

        try {
            const updatedAttendance = await prisma.attendance.update({
                where: { id: parseInt(id) },
                data
            });

            res.json({
                message: 'Attendance updated successfully',
                attendance: updatedAttendance
            });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ error: 'Attendance record not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Update attendance error:', error);
        res.status(500).json({ error: 'Error updating attendance' });
    }
};

// Delete attendance
const deleteAttendance = async (req, res) => {
    try {
        const { id } = req.params;

        try {
            await prisma.attendance.delete({
                where: { id: parseInt(id) }
            });
            res.json({ message: 'Attendance deleted successfully' });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ error: 'Attendance record not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Delete attendance error:', error);
        res.status(500).json({ error: 'Error deleting attendance' });
    }
};

// Get attendance statistics
const getAttendanceStats = async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const where = { date: today };

        // Filter by employee (for employee role)
        if (req.user.role === 'employee') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: req.user.id }
            });
            if (emp) {
                where.employee_id = emp.id;
            }
        }

        const [present, absent, halfDay, leave, avgHours] = await Promise.all([
            prisma.attendance.count({ where: { ...where, status: 'Present' } }),
            prisma.attendance.count({ where: { ...where, status: 'Absent' } }),
            prisma.attendance.count({ where: { ...where, status: 'Half-day' } }),
            prisma.attendance.count({ where: { ...where, status: 'Leave' } }),
            prisma.attendance.aggregate({
                where: { ...where, work_hours: { not: null } },
                _avg: { work_hours: true }
            })
        ]);

        res.json({
            stats: {
                present_today: present,
                absent_today: absent,
                half_day_today: halfDay,
                on_leave_today: leave,
                avg_work_hours_today: avgHours._avg.work_hours || 0
            }
        });

    } catch (error) {
        console.error('Get attendance stats error:', error);
        res.status(500).json({ error: 'Error fetching statistics' });
    }
};

module.exports = {
    getAllAttendance,
    getAttendanceById,
    clockIn,
    clockInWithFaceVerification,
    clockOut,
    markAttendance,
    updateAttendance,
    deleteAttendance,
    getAttendanceStats
};
