const prisma = require('../config/prisma');

// Get all office location configurations
const getAllOfficeLocations = async (req, res) => {
    try {
        const locations = await prisma.office_location_config.findMany({
            orderBy: { created_at: 'desc' }
        });

        res.json({ locations });
    } catch (error) {
        console.error('Get office locations error:', error);
        res.status(500).json({ error: 'Error fetching office locations' });
    }
};

// Get active office location configuration
const getActiveOfficeLocation = async (req, res) => {
    try {
        const location = await prisma.office_location_config.findFirst({
            where: { is_active: true }
        });

        if (!location) {
            return res.status(404).json({ error: 'No active office location configured' });
        }

        res.json({ location });
    } catch (error) {
        console.error('Get active office location error:', error);
        res.status(500).json({ error: 'Error fetching active office location' });
    }
};

// Get office location by ID
const getOfficeLocationById = async (req, res) => {
    try {
        const { id } = req.params;

        const location = await prisma.office_location_config.findUnique({
            where: { id: parseInt(id) }
        });

        if (!location) {
            return res.status(404).json({ error: 'Office location not found' });
        }

        res.json({ location });
    } catch (error) {
        console.error('Get office location error:', error);
        res.status(500).json({ error: 'Error fetching office location' });
    }
};

// Create office location configuration
const createOfficeLocation = async (req, res) => {
    try {
        const { name, address, latitude, longitude, radius_meters, is_active } = req.body;

        // Validate required fields
        if (!name || !latitude || !longitude) {
            return res.status(400).json({ 
                error: 'Name, latitude, and longitude are required' 
            });
        }

        const lat = parseFloat(latitude);
        const lon = parseFloat(longitude);
        const radius = radius_meters ? parseFloat(radius_meters) : 50;

        // Validate coordinates
        if (isNaN(lat) || isNaN(lon) || isNaN(radius)) {
            return res.status(400).json({ 
                error: 'Latitude, longitude, and radius must be valid numbers' 
            });
        }

        if (lat < -90 || lat > 90) {
            return res.status(400).json({ error: 'Invalid latitude. Must be between -90 and 90.' });
        }

        if (lon < -180 || lon > 180) {
            return res.status(400).json({ error: 'Invalid longitude. Must be between -180 and 180.' });
        }

        if (radius <= 0) {
            return res.status(400).json({ error: 'Radius must be greater than 0' });
        }

        // If setting this as active, deactivate all others
        if (is_active !== false) {
            await prisma.office_location_config.updateMany({
                where: { is_active: true },
                data: { is_active: false }
            });
        }

        const location = await prisma.office_location_config.create({
            data: {
                name,
                address,
                latitude: lat,
                longitude: lon,
                radius_meters: radius,
                is_active: is_active !== false
            }
        });

        res.status(201).json({
            message: 'Office location created successfully',
            location
        });
    } catch (error) {
        console.error('Create office location error:', error);
        res.status(500).json({ error: 'Error creating office location' });
    }
};

// Update office location configuration
const updateOfficeLocation = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, address, latitude, longitude, radius_meters, is_active } = req.body;

        // Check if location exists
        const existing = await prisma.office_location_config.findUnique({
            where: { id: parseInt(id) }
        });

        if (!existing) {
            return res.status(404).json({ error: 'Office location not found' });
        }

        const data = {};
        if (name !== undefined) data.name = name;
        if (address !== undefined) data.address = address;
        if (latitude !== undefined) {
            const lat = parseFloat(latitude);
            if (isNaN(lat) || lat < -90 || lat > 90) {
                return res.status(400).json({ error: 'Invalid latitude' });
            }
            data.latitude = lat;
        }
        if (longitude !== undefined) {
            const lon = parseFloat(longitude);
            if (isNaN(lon) || lon < -180 || lon > 180) {
                return res.status(400).json({ error: 'Invalid longitude' });
            }
            data.longitude = lon;
        }
        if (radius_meters !== undefined) {
            const radius = parseFloat(radius_meters);
            if (isNaN(radius) || radius <= 0) {
                return res.status(400).json({ error: 'Invalid radius. Must be greater than 0' });
            }
            data.radius_meters = radius;
        }
        if (is_active !== undefined) {
            // If activating this location, deactivate all others
            if (is_active === true) {
                await prisma.office_location_config.updateMany({
                    where: { 
                        is_active: true,
                        id: { not: parseInt(id) }
                    },
                    data: { is_active: false }
                });
            }
            data.is_active = is_active;
        }

        data.updated_at = new Date();

        const updatedLocation = await prisma.office_location_config.update({
            where: { id: parseInt(id) },
            data
        });

        res.json({
            message: 'Office location updated successfully',
            location: updatedLocation
        });
    } catch (error) {
        console.error('Update office location error:', error);
        res.status(500).json({ error: 'Error updating office location' });
    }
};

// Delete office location configuration
const deleteOfficeLocation = async (req, res) => {
    try {
        const { id } = req.params;

        const existing = await prisma.office_location_config.findUnique({
            where: { id: parseInt(id) }
        });

        if (!existing) {
            return res.status(404).json({ error: 'Office location not found' });
        }

        await prisma.office_location_config.delete({
            where: { id: parseInt(id) }
        });

        res.json({ message: 'Office location deleted successfully' });
    } catch (error) {
        console.error('Delete office location error:', error);
        res.status(500).json({ error: 'Error deleting office location' });
    }
};

module.exports = {
    getAllOfficeLocations,
    getActiveOfficeLocation,
    getOfficeLocationById,
    createOfficeLocation,
    updateOfficeLocation,
    deleteOfficeLocation
};
