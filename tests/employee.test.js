const prismaMock = require('./prisma.mock');
const request = require('supertest');
const app = require('../server');
const bcrypt = require('bcryptjs');

// Mock dependencies
jest.mock('../src/utils/email', () => ({
    sendPasswordResetEmail: jest.fn().mockResolvedValue(true),
    sendMFABackupCodes: jest.fn().mockResolvedValue(true),
    sendWelcomeEmail: jest.fn().mockResolvedValue(true),
}));

jest.mock('bcryptjs', () => ({
    hash: jest.fn(),
    compare: jest.fn(),
}));

// Mock Auth Middleware
jest.mock('../src/middleware/auth', () => ({
    protect: (req, res, next) => {
        req.user = { id: 1, role: 'admin', email: 'admin@test.com' };
        next();
    },
    verifyToken: (req, res, next) => {
        req.user = { id: 1, role: 'admin', email: 'admin@test.com' };
        next();
    },
    authorize: (...roles) => (req, res, next) => {
        next();
    },
    requireAdmin: (req, res, next) => {
        next();
    },
    requireHR: (req, res, next) => {
        next();
    },
    requireOwnerOrHR: (req, res, next) => {
        next();
    }
}));

describe('Employee API', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('GET /api/employees', () => {
        it('should get all employees successfully', async () => {
            const mockEmployees = [
                {
                    id: 1,
                    first_name: 'John',
                    last_name: 'Doe',
                    email: 'john@test.com',
                    departments: { name: 'IT' },
                    users: { email: 'john@test.com', role: 'employee' }
                }
            ];

            prismaMock.employees.count.mockResolvedValue(1);
            prismaMock.employees.findMany.mockResolvedValue(mockEmployees);

            const response = await request(app).get('/api/employees');

            expect(response.status).toBe(200);
            expect(response.body.employees).toHaveLength(1);
            expect(response.body.employees[0].first_name).toBe('John');
            expect(response.body.pagination.total).toBe(1);
        });

        it('should filter employees by search term', async () => {
            prismaMock.employees.count.mockResolvedValue(0);
            prismaMock.employees.findMany.mockResolvedValue([]);

            const response = await request(app).get('/api/employees?search=John');

            expect(response.status).toBe(200);
            expect(prismaMock.employees.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { first_name: { contains: 'John', mode: 'insensitive' } }
                        ])
                    })
                })
            );
        });
    });

    describe('POST /api/employees', () => {
        it('should create a new employee successfully', async () => {
            const newEmployeeData = {
                employee_code: 'EMP001',
                first_name: 'Jane',
                last_name: 'Doe',
                email: 'jane@test.com',
                department_id: 1,
                position: 'Developer',
                employment_type: 'Full-time',
                salary: 50000
            };

            // Mock check for existing employee code
            prismaMock.employees.findUnique.mockResolvedValue(null);

            // Mock transaction
            prismaMock.$transaction.mockImplementation(async (callback) => {
                return await callback(prismaMock);
            });

            // Mock employee creation
            prismaMock.employees.create.mockResolvedValue({
                id: 2,
                ...newEmployeeData,
                created_at: new Date(),
                updated_at: new Date()
            });

            const response = await request(app)
                .post('/api/employees')
                .send(newEmployeeData);

            expect(response.status).toBe(201);
            expect(response.body).toHaveProperty('message', 'Employee created successfully');
            expect(response.body.employee).toHaveProperty('email', 'jane@test.com');
        });

        it('should fail if employee code already exists', async () => {
            prismaMock.employees.findUnique.mockResolvedValue({ id: 1, employee_code: 'EMP001' });

            const response = await request(app)
                .post('/api/employees')
                .send({
                    employee_code: 'EMP001',
                    first_name: 'Jane',
                    last_name: 'Doe',
                    email: 'jane@test.com'
                });

            expect(response.status).toBe(400);
            expect(response.body).toHaveProperty('error', 'Employee code already exists');
        });

        it('should fail if required fields are missing', async () => {
            const response = await request(app)
                .post('/api/employees')
                .send({
                    first_name: 'Jane'
                });

            expect(response.status).toBe(400);
            expect(response.body).toHaveProperty('error', 'Required fields missing');
        });
    });

    describe('GET /api/employees/:id', () => {
        it('should get employee by id', async () => {
            const mockEmployee = {
                id: 1,
                first_name: 'John',
                last_name: 'Doe',
                departments: { name: 'IT' },
                users: { email: 'john@test.com', role: 'employee', is_active: true }
            };

            prismaMock.employees.findUnique.mockResolvedValue(mockEmployee);

            const response = await request(app).get('/api/employees/1');

            expect(response.status).toBe(200);
            expect(response.body.employee.first_name).toBe('John');
        });

        it('should return 404 if employee not found', async () => {
            prismaMock.employees.findUnique.mockResolvedValue(null);

            const response = await request(app).get('/api/employees/999');

            expect(response.status).toBe(404);
            expect(response.body).toHaveProperty('error', 'Employee not found');
        });
    });
});
