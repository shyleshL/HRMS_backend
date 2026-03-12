const prisma = require('../config/prisma');

// Get all departments
const getAllDepartments = async (req, res) => {
    try {
        const { is_active = 'all' } = req.query;

        const where = {};
        if (is_active !== 'all') {
            where.is_active = is_active === 'true';
        }

        const departments = await prisma.departments.findMany({
            where,
            include: {
                users: {
                    select: {
                        email: true,
                        employees: {
                            select: {
                                first_name: true,
                                last_name: true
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
                        email: true,
                        position: true,
                        is_active: true
                    }
                },
                _count: {
                    select: {
                        employees: {
                            where: { is_active: true }
                        },
                        teams: {
                            where: { is_active: true }
                        }
                    }
                }
            },
            orderBy: { name: 'asc' }
        });

        // Transform data
        const transformedDepartments = departments.map(dept => ({
            ...dept,
            head_email: dept.users?.email,
            head_name: dept.users?.employees?.[0]
                ? `${dept.users.employees[0].first_name} ${dept.users.employees[0].last_name}`
                : null,
            employee_count: dept._count.employees,
            team_count: dept._count.teams
        }));

        res.json({ departments: transformedDepartments });

    } catch (error) {
        console.error('Get departments error:', error);
        res.status(500).json({ error: 'Error fetching departments' });
    }
};

// Get department by ID
const getDepartmentById = async (req, res) => {
    try {
        const { id } = req.params;

        const department = await prisma.departments.findUnique({
            where: { id: parseInt(id) },
            include: {
                users: {
                    select: {
                        email: true,
                        employees: {
                            select: {
                                first_name: true,
                                last_name: true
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
                        email: true,
                        position: true,
                        is_active: true
                    },
                    orderBy: { first_name: 'asc' }
                }
            }
        });

        if (!department) {
            return res.status(404).json({ error: 'Department not found' });
        }

        // Transform data
        const transformedDepartment = {
            ...department,
            head_email: department.users?.email,
            head_name: department.users?.employees?.[0]
                ? `${department.users.employees[0].first_name} ${department.users.employees[0].last_name}`
                : null
        };

        // Separate employees list from department object
        const employees = department.employees;
        delete transformedDepartment.employees;
        delete transformedDepartment.users;

        res.json({
            department: transformedDepartment,
            employees
        });

    } catch (error) {
        console.error('Get department error:', error);
        res.status(500).json({ error: 'Error fetching department' });
    }
};

// Create new department
const createDepartment = async (req, res) => {
    try {
        const { name, description, head_id } = req.body;

        if (!name) {
            return res.status(400).json({ error: 'Department name is required' });
        }

        // Check if department already exists
        const existing = await prisma.departments.findFirst({
            where: { name }
        });

        if (existing) {
            return res.status(400).json({ error: 'Department with this name already exists' });
        }

        const newDepartment = await prisma.departments.create({
            data: {
                name,
                description,
                head_id: head_id ? parseInt(head_id) : null
            }
        });

        res.status(201).json({
            message: 'Department created successfully',
            department: newDepartment
        });

    } catch (error) {
        console.error('Create department error:', error);
        res.status(500).json({ error: 'Error creating department' });
    }
};

// Update department
const updateDepartment = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description, head_id, is_active } = req.body;

        const data = {};
        if (name !== undefined) data.name = name;
        if (description !== undefined) data.description = description;
        if (head_id !== undefined) data.head_id = head_id ? parseInt(head_id) : null;
        if (is_active !== undefined) data.is_active = is_active;

        if (Object.keys(data).length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        data.updated_at = new Date();

        try {
            const updatedDepartment = await prisma.departments.update({
                where: { id: parseInt(id) },
                data
            });

            res.json({
                message: 'Department updated successfully',
                department: updatedDepartment
            });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ error: 'Department not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Update department error:', error);
        res.status(500).json({ error: 'Error updating department' });
    }
};

// Delete department
const deleteDepartment = async (req, res) => {
    try {
        const { id } = req.params;

        // Check if department has employees
        const employeeCount = await prisma.employees.count({
            where: {
                department_id: parseInt(id),
                is_active: true
            }
        });

        if (employeeCount > 0) {
            return res.status(400).json({
                error: 'Cannot delete department with active employees. Please reassign or remove employees first.'
            });
        }

        try {
            await prisma.departments.delete({
                where: { id: parseInt(id) }
            });
            res.json({ message: 'Department deleted successfully' });
        } catch (e) {
            if (e.code === 'P2025') {
                return res.status(404).json({ error: 'Department not found' });
            }
            throw e;
        }

    } catch (error) {
        console.error('Delete department error:', error);
        res.status(500).json({ error: 'Error deleting department' });
    }
};

// Get teams by department name
const getTeamsByDepartmentName = async (req, res) => {
    try {
        const { name } = req.query;

        if (!name) {
            return res.status(400).json({ error: 'Department name is required as query parameter' });
        }

        // Find department by name
        const department = await prisma.departments.findFirst({
            where: {
                name: {
                    equals: name,
                    mode: 'insensitive' // Case-insensitive search
                }
            }
        });

        if (!department) {
            return res.status(404).json({ error: 'Department not found' });
        }

        // Get all teams for this department
        const teams = await prisma.teams.findMany({
            where: {
                department_id: department.id
            },
            include: {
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
                                position: true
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
                                position: true
                            }
                        }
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
            id: team.id,
            name: team.name,
            description: team.description,
            is_active: team.is_active,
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
            employee_count: team._count.employees
        }));

        res.json({
            department: {
                id: department.id,
                name: department.name,
                description: department.description
            },
            teams: transformedTeams
        });

    } catch (error) {
        console.error('Get teams by department name error:', error);
        res.status(500).json({ error: 'Error fetching teams' });
    }
};

// Get team details with all members (manager, teamlead, employees)
const getTeamDetails = async (req, res) => {
    try {
        const { teamId } = req.params;

        const team = await prisma.teams.findUnique({
            where: { id: parseInt(teamId) },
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
                                full_name: true,
                                email: true,
                                phone: true,
                                position: true,
                                date_of_joining: true,
                                employment_type: true,
                                salary: true,
                                is_active: true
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
                                full_name: true,
                                email: true,
                                phone: true,
                                position: true,
                                date_of_joining: true,
                                employment_type: true,
                                salary: true,
                                is_active: true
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
        console.error('Get team details error:', error);
        res.status(500).json({ error: 'Error fetching team details' });
    }
};

module.exports = {
    getAllDepartments,
    getDepartmentById,
    createDepartment,
    updateDepartment,
    deleteDepartment,
    getTeamsByDepartmentName,
    getTeamDetails
};
