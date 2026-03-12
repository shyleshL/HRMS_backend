const prisma = require('../config/prisma');

/**
 * Get all calendar events
 */
const getAllCalendarEvents = async (req, res) => {
    try {
        const { year, month, is_holiday, leave_type } = req.query;

        const where = {};

        // Filter by year and/or month
        if (year || month) {
            const startDate = new Date(
                year ? parseInt(year) : new Date().getFullYear(),
                month ? parseInt(month) - 1 : 0,
                1
            );
            const endDate = new Date(
                year ? parseInt(year) : new Date().getFullYear(),
                month ? parseInt(month) : 12,
                0
            );
            where.date = {
                gte: startDate,
                lte: endDate
            };
        }

        // Filter by is_holiday
        if (is_holiday !== undefined) {
            where.is_holiday = is_holiday === 'true' || is_holiday === true;
        }

        // Filter by leave_type
        if (leave_type !== undefined) {
            where.leave_type = leave_type;
        }

        const events = await prisma.company_calendar.findMany({
            where,
            include: {
                created_by_user: {
                    select: {
                        id: true,
                        email: true,
                        employees: {
                            select: {
                                first_name: true,
                                last_name: true
                            }
                        }
                    }
                },
                updated_by_user: {
                    select: {
                        id: true,
                        email: true,
                        employees: {
                            select: {
                                first_name: true,
                                last_name: true
                            }
                        }
                    }
                }
            },
            orderBy: { date: 'asc' }
        });

        // Transform data
        const transformedEvents = events.map(event => ({
            id: event.id,
            title: event.title,
            description: event.description,
            date: event.date,
            is_holiday: event.is_holiday,
            leave_type: event.leave_type,
            created_by: event.created_by,
            created_by_name: event.created_by_user?.employees
                ? `${event.created_by_user.employees.first_name} ${event.created_by_user.employees.last_name}`
                : event.created_by_user?.email || null,
            updated_by: event.updated_by,
            updated_by_name: event.updated_by_user?.employees
                ? `${event.updated_by_user.employees.first_name} ${event.updated_by_user.employees.last_name}`
                : event.updated_by_user?.email || null,
            created_at: event.created_at,
            updated_at: event.updated_at
        }));

        res.json({
            success: true,
            count: transformedEvents.length,
            events: transformedEvents
        });

    } catch (error) {
        console.error('Get calendar events error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching calendar events'
        });
    }
};

/**
 * Get calendar event by ID
 */
const getCalendarEventById = async (req, res) => {
    try {
        const { id } = req.params;

        const event = await prisma.company_calendar.findUnique({
            where: { id: parseInt(id) },
            include: {
                created_by_user: {
                    select: {
                        id: true,
                        email: true,
                        employees: {
                            select: {
                                first_name: true,
                                last_name: true
                            }
                        }
                    }
                },
                updated_by_user: {
                    select: {
                        id: true,
                        email: true,
                        employees: {
                            select: {
                                first_name: true,
                                last_name: true
                            }
                        }
                    }
                }
            }
        });

        if (!event) {
            return res.status(404).json({
                success: false,
                error: 'Calendar event not found'
            });
        }

        const transformedEvent = {
            id: event.id,
            title: event.title,
            description: event.description,
            date: event.date,
            is_holiday: event.is_holiday,
            leave_type: event.leave_type,
            created_by: event.created_by,
            created_by_name: event.created_by_user?.employees
                ? `${event.created_by_user.employees.first_name} ${event.created_by_user.employees.last_name}`
                : event.created_by_user?.email || null,
            updated_by: event.updated_by,
            updated_by_name: event.updated_by_user?.employees
                ? `${event.updated_by_user.employees.first_name} ${event.updated_by_user.employees.last_name}`
                : event.updated_by_user?.email || null,
            created_at: event.created_at,
            updated_at: event.updated_at
        };

        res.json({
            success: true,
            event: transformedEvent
        });

    } catch (error) {
        console.error('Get calendar event error:', error);
        res.status(500).json({
            success: false,
            error: 'Error fetching calendar event'
        });
    }
};

/**
 * Create calendar event
 */
const createCalendarEvent = async (req, res) => {
    try {
        const { title, description, date, is_holiday = true, leave_type } = req.body;

        // Validation
        if (!title || !date) {
            return res.status(400).json({
                success: false,
                error: 'Title and date are required'
            });
        }

        // Validate date format
        const eventDate = new Date(date);
        if (isNaN(eventDate.getTime())) {
            return res.status(400).json({
                success: false,
                error: 'Invalid date format'
            });
        }

        // Validate leave_type if provided
        const validLeaveTypes = ['NATIONAL_HOLIDAY', 'RESTRICTED_HOLIDAY', 'FUNCTIONAL_HOLIDAY'];
        if (leave_type && !validLeaveTypes.includes(leave_type)) {
            return res.status(400).json({
                success: false,
                error: `Invalid leave_type. Must be one of: ${validLeaveTypes.join(', ')}`
            });
        }

        // Check if event already exists for this date with same title
        const existingEvent = await prisma.company_calendar.findFirst({
            where: {
                date: eventDate,
                title: title.trim()
            }
        });

        if (existingEvent) {
            return res.status(400).json({
                success: false,
                error: 'Calendar event with this title already exists for this date'
            });
        }

        const newEvent = await prisma.company_calendar.create({
            data: {
                title: title.trim(),
                description: description?.trim() || null,
                date: eventDate,
                is_holiday: is_holiday !== undefined ? is_holiday : true,
                leave_type: leave_type || null,
                created_by: req.user.id,
                updated_by: req.user.id
            }
        });

        res.status(201).json({
            success: true,
            message: 'Calendar event created successfully',
            event: newEvent
        });

    } catch (error) {
        console.error('Create calendar event error:', error);
        res.status(500).json({
            success: false,
            error: 'Error creating calendar event'
        });
    }
};

/**
 * Update calendar event
 */
const updateCalendarEvent = async (req, res) => {
    try {
        const { id } = req.params;
        const { title, description, date, is_holiday, leave_type } = req.body;

        // Check if event exists
        const existingEvent = await prisma.company_calendar.findUnique({
            where: { id: parseInt(id) }
        });

        if (!existingEvent) {
            return res.status(404).json({
                success: false,
                error: 'Calendar event not found'
            });
        }

        // Check if the holiday date has already passed
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const eventDate = new Date(existingEvent.date);
        eventDate.setHours(0, 0, 0, 0);

        if (eventDate < today) {
            return res.status(400).json({
                success: false,
                error: 'Cannot update past holidays'
            });
        }

        // Validate leave_type if provided
        const validLeaveTypes = ['NATIONAL_HOLIDAY', 'RESTRICTED_HOLIDAY', 'FUNCTIONAL_HOLIDAY'];
        if (leave_type !== undefined) {
            if (leave_type !== null && !validLeaveTypes.includes(leave_type)) {
                return res.status(400).json({
                    success: false,
                    error: `Invalid leave_type. Must be one of: ${validLeaveTypes.join(', ')}`
                });
            }
        }

        const updateData = {
            updated_by: req.user.id,
            updated_at: new Date()
        };

        if (title !== undefined) updateData.title = title.trim();
        if (description !== undefined) updateData.description = description?.trim() || null;
        if (date !== undefined) {
            const eventDate = new Date(date);
            if (isNaN(eventDate.getTime())) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid date format'
                });
            }
            updateData.date = eventDate;
        }
        if (is_holiday !== undefined) updateData.is_holiday = is_holiday;
        if (leave_type !== undefined) updateData.leave_type = leave_type || null;

        // Check for duplicate if title or date is being updated
        if (title !== undefined || date !== undefined) {
            const checkTitle = title !== undefined ? title.trim() : existingEvent.title;
            const checkDate = date !== undefined ? new Date(date) : existingEvent.date;

            const duplicate = await prisma.company_calendar.findFirst({
                where: {
                    date: checkDate,
                    title: checkTitle,
                    id: { not: parseInt(id) }
                }
            });

            if (duplicate) {
                return res.status(400).json({
                    success: false,
                    error: 'Calendar event with this title already exists for this date'
                });
            }
        }

        const updatedEvent = await prisma.company_calendar.update({
            where: { id: parseInt(id) },
            data: updateData
        });

        res.json({
            success: true,
            message: 'Calendar event updated successfully',
            event: updatedEvent
        });

    } catch (error) {
        console.error('Update calendar event error:', error);
        if (error.code === 'P2025') {
            return res.status(404).json({
                success: false,
                error: 'Calendar event not found'
            });
        }
        res.status(500).json({
            success: false,
            error: 'Error updating calendar event'
        });
    }
};

/**
 * Delete calendar event
 */
const deleteCalendarEvent = async (req, res) => {
    try {
        const { id } = req.params;

        // Check if event exists
        const existingEvent = await prisma.company_calendar.findUnique({
            where: { id: parseInt(id) }
        });

        if (!existingEvent) {
            return res.status(404).json({
                success: false,
                error: 'Calendar event not found'
            });
        }

        // Check if the holiday date has already passed
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const eventDate = new Date(existingEvent.date);
        eventDate.setHours(0, 0, 0, 0);

        if (eventDate < today) {
            return res.status(400).json({
                success: false,
                error: 'Cannot delete past holidays'
            });
        }

        await prisma.company_calendar.delete({
            where: { id: parseInt(id) }
        });

        res.json({
            success: true,
            message: 'Calendar event deleted successfully'
        });

    } catch (error) {
        console.error('Delete calendar event error:', error);
        if (error.code === 'P2025') {
            return res.status(404).json({
                success: false,
                error: 'Calendar event not found'
            });
        }
        res.status(500).json({
            success: false,
            error: 'Error deleting calendar event'
        });
    }
};

module.exports = {
    getAllCalendarEvents,
    getCalendarEventById,
    createCalendarEvent,
    updateCalendarEvent,
    deleteCalendarEvent
};

