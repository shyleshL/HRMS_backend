const prismaMock = require('./prisma.mock');
const request = require('supertest');
const app = require('../server');
const bcrypt = require('bcryptjs');

// Mock email utility
jest.mock('../src/utils/email', () => ({
    sendPasswordResetEmail: jest.fn().mockResolvedValue(true),
    sendMFABackupCodes: jest.fn().mockResolvedValue(true),
    sendWelcomeEmail: jest.fn().mockResolvedValue(true),
}));

// Mock bcrypt
jest.mock('bcryptjs', () => ({
    hash: jest.fn(),
    compare: jest.fn(),
}));

describe('Auth API', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('POST /api/auth/register', () => {
        it('should register a new user successfully', async () => {
            // Mock user check (no existing user)
            prismaMock.users.findUnique.mockResolvedValue(null);

            // Mock password hashing
            bcrypt.hash.mockResolvedValue('hashed_password');

            // Mock transaction
            prismaMock.$transaction.mockImplementation(async (callback) => {
                return await callback(prismaMock);
            });

            // Mock user creation
            const newUser = { id: 1, email: 'test@test.com', role: 'employee', created_at: new Date() };
            prismaMock.users.create.mockResolvedValue(newUser);

            const response = await request(app)
                .post('/api/auth/register')
                .send({
                    email: 'test@test.com',
                    password: 'password123',
                    role: 'employee',
                });

            expect(response.status).toBe(201);
            expect(response.body).toHaveProperty('message', 'User registered successfully');
            expect(prismaMock.users.create).toHaveBeenCalled();
        });

        it('should fail with duplicate email', async () => {
            // Mock user check (user exists)
            prismaMock.users.findUnique.mockResolvedValue({ id: 1, email: 'test2@test.com' });

            const response = await request(app)
                .post('/api/auth/register')
                .send({
                    email: 'test2@test.com',
                    password: 'password123',
                });

            expect(response.status).toBe(400);
            expect(response.body).toHaveProperty('error', 'User already exists with this email');
        });

        it('should fail with missing fields', async () => {
            const response = await request(app)
                .post('/api/auth/register')
                .send({
                    email: 'test3@test.com',
                });

            expect(response.status).toBe(400);
            expect(response.body).toHaveProperty('error', 'Email and password are required');
        });
    });

    describe('POST /api/auth/login', () => {
        it('should login successfully with valid credentials', async () => {
            const user = {
                id: 1,
                email: 'testlogin@test.com',
                password: 'hashed_password',
                role: 'employee',
                is_active: true,
                mfa_enabled: false
            };

            // Mock user retrieval
            prismaMock.users.findUnique.mockResolvedValue(user);

            // Mock bcrypt comparison
            bcrypt.compare.mockResolvedValue(true);

            // Mock employee retrieval
            prismaMock.employees.findFirst.mockResolvedValue(null);

            const response = await request(app)
                .post('/api/auth/login')
                .send({
                    email: 'testlogin@test.com',
                    password: 'password123',
                });

            expect(response.status).toBe(200);
            expect(response.body).toHaveProperty('token');
            expect(response.body.user).toHaveProperty('email', 'testlogin@test.com');
        });

        it('should fail with invalid password', async () => {
            const user = {
                id: 1,
                email: 'testlogin@test.com',
                password: 'hashed_password',
                role: 'employee',
                is_active: true,
                mfa_enabled: false
            };

            // Mock user retrieval
            prismaMock.users.findUnique.mockResolvedValue(user);

            // Mock bcrypt comparison
            bcrypt.compare.mockResolvedValue(false);

            const response = await request(app)
                .post('/api/auth/login')
                .send({
                    email: 'testlogin@test.com',
                    password: 'wrongpassword',
                });

            expect(response.status).toBe(401);
            expect(response.body).toHaveProperty('error', 'Invalid credentials');
        });

        it('should fail with non-existent email', async () => {
            // Mock user retrieval (no user found)
            prismaMock.users.findUnique.mockResolvedValue(null);

            const response = await request(app)
                .post('/api/auth/login')
                .send({
                    email: 'nonexistent@test.com',
                    password: 'password123',
                });

            expect(response.status).toBe(401);
            expect(response.body).toHaveProperty('error', 'Invalid credentials');
        });
    });

    describe('GET /api/auth/profile', () => {
        let authToken;

        beforeEach(async () => {
            // Setup a mock token for the test
            // We don't need to actually login if we mock the middleware or just use a valid signed token
            // But since we are testing the full stack including middleware (which uses prisma), 
            // we need to ensure the middleware's prisma call is also mocked.

            // The middleware calls prisma.users.findUnique to verify the user from the token.
            // So we just need to mock that call.

            // We can generate a real token using jsonwebtoken since we have the secret
            const jwt = require('jsonwebtoken');
            const jwtConfig = require('../src/config/jwt');
            authToken = jwt.sign({ userId: 1, email: 'testprofile@test.com', role: 'employee' }, jwtConfig.secret);
        });

        it('should get user profile with valid token', async () => {
            const userWithProfile = {
                id: 1,
                email: 'testprofile@test.com',
                role: 'employee',
                is_active: true,
                mfa_enabled: false,
                created_at: new Date(),
                employees: [{
                    id: 101,
                    first_name: 'Test',
                    last_name: 'User',
                    employee_code: 'EMP001',
                    departments: { name: 'IT' }
                }]
            };

            // Mock user retrieval for middleware AND profile endpoint
            // Middleware calls findUnique with select
            // Controller calls findUnique with include
            // We can just return the full object for both calls or use mockResolvedValueOnce

            // Middleware call
            prismaMock.users.findUnique.mockResolvedValueOnce(userWithProfile);

            // Controller call
            prismaMock.users.findUnique.mockResolvedValueOnce(userWithProfile);

            const response = await request(app)
                .get('/api/auth/profile')
                .set('Authorization', `Bearer ${authToken}`);

            expect(response.status).toBe(200);
            expect(response.body.user).toHaveProperty('email', 'testprofile@test.com');
            expect(response.body.user).toHaveProperty('first_name', 'Test');
        });

        it('should fail without authentication token', async () => {
            const response = await request(app)
                .get('/api/auth/profile');

            expect(response.status).toBe(401);
        });
    });
});
