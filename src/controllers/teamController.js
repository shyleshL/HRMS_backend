const prisma = require('../config/prisma');

// Get all teams
const getAllTeams = async (req, res) => {
    try {
        const { is_active = 'all', department_id } = req.query;

        const where = {};
        if (is_active !== 'all') {
            where.is_active = is_active === 'true';
        }
        if (department_id) {
            where.department_id = parseInt(department_id);
        }

        const teams = await prisma.teams.findMany({
            where,
            include: {
                departments: {
                    select: {
                        id: true,
                        name: true
                    }
                },
                manager: {
                    select: {
                        id: true,
                        email: true,
                        employees: {
                            select: {
                                first_name: true,
                                last_name: true,
                                employee_code: true
                            }
                        }
                    }
                },
                teamlead: {
                    select: {
                        id: true,
                        email: true,
                        employees: {
                            select: {
                                first_name: true,
                                last_name: true,
                                employee_code: true
                            }
                        }
                    }
                },
                employees: {
                    select: {
                        id: true,
                        employee_code: true,
                        first_name: true,
                        last_name: true,
                        full_name: true,
                        email: true,
                        position: true,
                        is_active: true
                    }
                },
                _count: {
                    select: {
                        employees: {
                            where: { is_active: true }
                        }
                    }
                }
            },
            orderBy: { name: 'asc' }
        });

        // Transform data
        const transformedTeams = teams.map(team => ({
            ...team,
            department_name: team.departments?.name,
            manager_name: team.manager?.employees?.[0]
                ? `${team.manager.employees[0].first_name} ${team.manager.employees[0].last_name}`
                : null,
            manager_email: team.manager?.email,
            teamlead_name: team.teamlead?.employees?.[0]
                ? `${team.teamlead.employees[0].first_name} ${team.teamlead.employees[0].last_name}`
                : null,
            teamlead_email: team.teamlead?.email,
            employee_count: team._count.employees
        }));

        res.json({ teams: transformedTeams });

    } catch (error) {
        console.error('Get teams error:', error);
        res.status(500).json({ error: 'Error fetching teams' });
    }
};

// Get team by ID with all members
const getTeamById = async (req, res) => {
    try {
        const { id } = req.params;

        const team = await prisma.teams.findUnique({
            where: { id: parseInt(id) },
            include: {
                departments: {
                    select: {
                        id: true,
                        name: true,
                        description: true
                    }
                },
                manager: {
                    select: {
                        id: true,
                        email: true,
                        employees: {
                            select: {
                                id: true,
                                employee_code: true,
                                first_name: true,
                                last_name: true,
                                email: true,
                                position: true,
                                phone: true
                            }
                        }
                    }
                },
                teamlead: {
                    select: {
                        id: true,
                        email: true,
                        employees: {
                            select: {
                                id: true,
                                employee_code: true,
                                first_name: true,
                                last_name: true,
                                email: true,
                                position: true,
                                phone: true
                            }
                        }
                    }
                },
                employees: {
                    select: {
                        id: true,
                        employee_code: true,
                        first_name: true,
                        last_name: true,
                        full_name: true,
                        email: true,
                        phone: true,
                        position: true,
                        date_of_joining: true,
                        employment_type: true,
                        salary: true,
                        is_active: true
                    },
                    orderBy: { first_name: 'asc' }
                }
            }
        });

        if (!team) {
            return res.status(404).json({ error: 'Team not found' });
        }

        // Transform data
        const transformedTeam = {
            id: team.id,
            name: team.name,
            description: team.description,
            is_active: team.is_active,
            created_at: team.created_at,
            updated_at: team.updated_at,
            department: {
                id: team.departments.id,
                name: team.departments.name,
                description: team.departments.description
            },
            manager: {
                id: team.manager.id,
                email: team.manager.email,
                employee: team.manager.employees?.[0] || null
            },
            teamlead: {
                id: team.teamlead.id,
                email: team.teamlead.email,
                employee: team.teamlead.employees?.[0] || null
            },
            employees: team.employees,
            total_members: team.employees.length
        };

        res.json({ team: transformedTeam });

    } catch (error) {
        console.error('Get team error:', error);
        res.status(500).json({ error: 'Error fetching team' });
    }
};

// Create new team
const createTeam = async (req, res) => {
    try {
        const { name, description, department_id, manager_id, teamlead_id, member_ids } = req.body;

        // Validation
        if (!name) {
            return res.status(400).json({ error: 'Team name is required' });
        }
        if (!department_id) {
            return res.status(400).json({ error: 'Department ID is required' });
        }
        if (!manager_id) {
            return res.status(400).json({ error: 'Manager ID is required' });
        }
        if (!teamlead_id) {
            return res.status(400).json({ error: 'Team Lead ID is required' });
        }

        // Check if department exists
        const department = await prisma.departments.findUnique({
            where: { id: parseInt(department_id) }
        });

        if (!department) {
            return res.status(400).json({ error: 'Department not found' });
        }

        // Check if manager exists
        const manager = await prisma.users.findUnique({
            where: { id: parseInt(manager_id) }
        });

        if (!manager) {
            return res.status(400).json({ error: 'Manager not found' });
        }

        // Check if teamlead exists
        const teamlead = await prisma.users.findUnique({
            where: { id: parseInt(teamlead_id) }
        });

        if (!teamlead) {
            return res.status(400).json({ error: 'Team Lead not found' });
        }

        // Check if team name already exists in the same department
        const existing = await prisma.teams.findFirst({
            where: {
                name,
                department_id: parseInt(department_id)
            }
        });

        if (existing) {
            return res.status(400).json({ error: 'Team with this name already exists in this department' });
        }

        const createData = {
            name,
            description,
            department_id: parseInt(department_id),
            manager_id: parseInt(manager_id),
            teamlead_id: parseInt(teamlead_id)
        };

        // Add members if provided
        if (member_ids && Array.isArray(member_ids) && member_ids.length > 0) {
            createData.employees = {
                connect: member_ids.map(id => ({ id: parseInt(id) }))
            };
        }

        const newTeam = await prisma.teams.create({
            data: createData
        });

        res.status(201).json({
            message: 'Team created successfully',
            team: newTeam
        });

    } catch (error) {
        console.error('Create team error:', error);
        res.status(500).json({ error: 'Error creating team' });
    }
};

// Update team
const updateTeam = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description, department_id, manager_id, teamlead_id, is_active, member_ids } = req.body;

        const teamId = parseInt(id);

        // Check if team exists
        const existingTeam = await prisma.teams.findUnique({
            where: { id: teamId }
        });

        if (!existingTeam) {
            return res.status(404).json({ error: 'Team not found' });
        }

        const data = {};
        if (name !== undefined) data.name = name;
        if (description !== undefined) data.description = description;
        if (is_active !== undefined) data.is_active = is_active;

        // Validate and update department_id if provided
        if (department_id !== undefined) {
            const department = await prisma.departments.findUnique({
                where: { id: parseInt(department_id) }
            });

            if (!department) {
                return res.status(400).json({ error: 'Department not found' });
            }

            // Check if team name already exists in the new department
            if (name || existingTeam.name) {
                const existing = await prisma.teams.findFirst({
                    where: {
                        name: name || existingTeam.name,
                        department_id: parseInt(department_id),
                        id: { not: teamId }
                    }
                });

                if (existing) {
                    return res.status(400).json({ error: 'Team with this name already exists in this department' });
                }
            }

            data.department_id = parseInt(department_id);
        }

        // Validate and update manager_id if provided
        if (manager_id !== undefined) {
            const manager = await prisma.users.findUnique({
                where: { id: parseInt(manager_id) }
            });

            if (!manager) {
                return res.status(400).json({ error: 'Manager not found' });
            }

            data.manager_id = parseInt(manager_id);
        }

        // Validate and update teamlead_id if provided
        if (teamlead_id !== undefined) {
            const teamlead = await prisma.users.findUnique({
                where: { id: parseInt(teamlead_id) }
            });

            if (!teamlead) {
                return res.status(400).json({ error: 'Team Lead not found' });
            }

            data.teamlead_id = parseInt(teamlead_id);
        }

        // Handle member updates if provided
        if (member_ids && Array.isArray(member_ids)) {
            // First, remove members not in the list
            await prisma.employees.updateMany({
                where: {
                    team_id: teamId,
                    id: { notIn: member_ids.map(id => parseInt(id)) }
                },
                data: { team_id: null }
            });

            // Then add new members
            await prisma.employees.updateMany({
                where: {
                    id: { in: member_ids.map(id => parseInt(id)) }
                },
                data: { team_id: teamId }
            });
        }

        if (Object.keys(data).length === 0 && !member_ids) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        data.updated_at = new Date();

        const updatedTeam = await prisma.teams.update({
            where: { id: teamId },
            data
        });

        res.json({
            message: 'Team updated successfully',
            team: updatedTeam
        });

    } catch (error) {
        console.error('Update team error:', error);
        res.status(500).json({ error: 'Error updating team' });
    }
};

// Delete team
const deleteTeam = async (req, res) => {
    try {
        const { id } = req.params;
        const teamId = parseInt(id);

        // Check if team has employees
        const employeeCount = await prisma.employees.count({
            where: {
                team_id: teamId,
                is_active: true
            }
        });

        if (employeeCount > 0) {
            return res.status(400).json({
                error: 'Cannot delete team with active employees. Please reassign or remove employees first.'
            });
        }

        try {
            await prisma.teams.delete({
                where: { id: teamId }
            });
            res.json({ message: 'Team deleted successfully' });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ error: 'Team not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Delete team error:', error);
        res.status(500).json({ error: 'Error deleting team' });
    }
};

module.exports = {
    getAllTeams,
    getTeamById,
    createTeam,
    updateTeam,
    deleteTeam
};
