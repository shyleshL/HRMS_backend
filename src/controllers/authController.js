const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const jwtConfig = require('../config/jwt');
const { sendPasswordChangeEmail } = require('../services/emailService');
const { logAuthEvent, generateSessionId } = require('../services/loginLogService');
const { 
    validatePasswordComplexity, 
    validatePasswordNotMatchesUserInfo,
    checkPasswordHistory,
    savePasswordToHistory,
    isPasswordExpired,
    getDaysUntilPasswordExpiry
} = require('../utils/password');
const { 
    isAccountLocked, 
    handleFailedLoginAttempt, 
    resetFailedLoginAttempts 
} = require('../utils/accountLockout');

// Register new user (Admin only in production, open for setup)
const register = async (req, res) => {
    try {
        const { email, password, role = 'employee', employeeData, first_name, last_name } = req.body;

        // Validation
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }

        if (password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters' });
        }

        // Check if user already exists
        const existingUser = await prisma.users.findUnique({
            where: { email }
        });

        if (existingUser) {
            return res.status(400).json({ error: 'User already exists with this email' });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Normalize role and fetch role_id from roles table
        const targetRole = role.toLowerCase();
        const roleRecord = await prisma.roles.findUnique({
            where: { name: targetRole }
        });

        // Transaction to create user and optional employee
        const result = await prisma.$transaction(async (tx) => {
            // Create user with role_id
            const user = await tx.users.create({
                data: {
                    email,
                    password: hashedPassword,
                    role: targetRole,
                    role_id: roleRecord?.id || null,
                    is_active: true,
                    must_change_password: true
                },
                select: {
                    id: true,
                    email: true,
                    role: true,
                    role_id: true,
                    created_at: true
                }
            });

            // If employee data is provided OR first_name/last_name given, create employee record
            if (employeeData || (first_name && last_name)) {
                const empFirstName = employeeData?.first_name || first_name;
                const empLastName = employeeData?.last_name || last_name;

                // Generate employee code
                const lastEmployee = await tx.employees.findFirst({
                    orderBy: { id: 'desc' },
                    select: { employee_code: true }
                });

                let nextNum = 1;
                if (lastEmployee && lastEmployee.employee_code) {
                    const match = lastEmployee.employee_code.match(/EMP(\d+)/);
                    if (match) {
                        nextNum = parseInt(match[1]) + 1;
                    }
                }
                const employeeCode = employeeData?.employee_code || `EMP${String(nextNum).padStart(5, '0')}`;

                await tx.employees.create({
                    data: {
                        user_id: user.id,
                        employee_code: employeeCode,
                        first_name: empFirstName,
                        last_name: empLastName,
                        full_name: `${empFirstName} ${empLastName}`,
                        email,
                        department_id: employeeData?.department_id,
                        position: employeeData?.position,
                        date_of_joining: employeeData?.date_of_joining ? new Date(employeeData.date_of_joining) : null,
                        is_active: true,
                        profile_completed: false
                    }
                });
            }

            return user;
        });

        res.status(201).json({
            message: 'User registered successfully',
            user: result
        });

    } catch (error) {
        console.error('Register error:', error);
        res.status(500).json({ error: 'Error registering user' });
    }
};

// Login user
const login = async (req, res) => {
    let sessionId = null;
    let user = null;
    
    try {
        const { email, password } = req.body;

        // Validation
        if (!email || !password) {
            // Log invalid request
            await logAuthEvent(req, {
                event: 'LOGIN_ATTEMPT',
                status: 'FAILURE',
                email: email || null,
                reason: 'Missing email or password'
            });
            return res.status(400).json({ error: 'Email and password are required' });
        }

        // Generate session ID for tracking
        sessionId = generateSessionId();

        // Get user with role details
        user = await prisma.users.findUnique({
            where: { email },
            include: {
                roles: true
            }
        });

        if (!user) {
            // Log failed login attempt (user not found)
            await logAuthEvent(req, {
                event: 'LOGIN_ATTEMPT',
                status: 'FAILURE',
                reason: 'User not found',
                session_id: sessionId
            });
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Check if account is locked
        if (isAccountLocked(user)) {
            const remainingMinutes = require('../utils/accountLockout').getLockoutRemainingTime(user.locked_until);
            await logAuthEvent(req, {
                event: 'LOGIN_ATTEMPT',
                status: 'FAILURE',
                user_id: user.id,
                reason: `Account is locked. Try again after ${remainingMinutes} minutes.`,
                session_id: sessionId
            });
            return res.status(423).json({ 
                error: `Account is locked due to multiple failed login attempts. Please try again after ${remainingMinutes} minutes.` 
            });
        }

        // Check if user is active
        if (!user.is_active) {
            // Log inactive account attempt
            await logAuthEvent(req, {
                event: 'LOGIN_ATTEMPT',
                status: 'FAILURE',
                user_id: user.id,
                reason: 'Account is inactive',
                session_id: sessionId
            });
            return res.status(401).json({ error: 'Account is inactive' });
        }

        // Verify password
        const isValidPassword = await bcrypt.compare(password, user.password);

        if (!isValidPassword) {
            // Handle failed login attempt (increment counter, lock if needed)
            const lockoutResult = await handleFailedLoginAttempt(user.id);
            
            // Log failed password attempt
            await logAuthEvent(req, {
                event: 'LOGIN_ATTEMPT',
                status: 'FAILURE',
                user_id: user.id,
                reason: lockoutResult.isLocked 
                    ? `Invalid password. Account locked for ${lockoutResult.remainingMinutes} minutes.`
                    : `Invalid password. ${lockoutResult.attemptsRemaining || 0} attempts remaining.`,
                session_id: sessionId
            });
            
            if (lockoutResult.isLocked) {
                return res.status(423).json({
                    error: lockoutResult.message || 'Account locked due to multiple failed attempts'
                });
            }

            // Custom warning for last attempt
            if (lockoutResult.attemptsRemaining === 1) {
                return res.status(401).json({
                    error: 'Invalid credentials. Warning: Your account will be locked after 1 more failed attempt.'
                });
            }
            
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Reset failed login attempts on successful password verification
        await resetFailedLoginAttempts(user.id);

        // Check if password has expired (90 days)
        const passwordExpired = isPasswordExpired(user.password_changed_at);
        const daysUntilExpiry = getDaysUntilPasswordExpiry(user.password_changed_at);
        
        // Check if MFA is enabled
        if (user.mfa_enabled) {
            // Log successful password verification, MFA required
            await logAuthEvent(req, {
                event: 'LOGIN_ATTEMPT',
                status: 'SUCCESS',
                user_id: user.id,
                method: 'PASSWORD',
                mfa_required: true,
                session_id: sessionId,
                metadata: {
                    password_expired: passwordExpired,
                    days_until_expiry: daysUntilExpiry
                }
            });
            
            return res.json({
                mfa_required: true,
                user_id: user.id,
                email: user.email,
                session_id: sessionId,
                password_expired: passwordExpired,
                days_until_expiry: daysUntilExpiry,
                message: 'MFA verification required'
            });
        }

        // Check if password change is required (first time or expired)
        if (user.must_change_password || passwordExpired) {
            // Generate a temporary token for password change only
            const tempToken = jwt.sign(
                {
                    userId: user.id,
                    email: user.email,
                    role: user.role, // legacy
                    purpose: 'password_change'
                },
                jwtConfig.secret,
                { expiresIn: '15m' }
            );

            const changeReason = user.must_change_password 
                ? 'Password change required on first login'
                : `Password expired. Last changed ${Math.floor((new Date() - new Date(user.password_changed_at || user.created_at)) / (1000 * 60 * 60 * 24))} days ago.`;

            return res.json({
                password_change_required: true,
                user_id: user.id,
                email: user.email,
                temp_token: tempToken,
                password_expired: passwordExpired,
                days_until_expiry: daysUntilExpiry,
                message: changeReason
            });
        }

        // Get employee details if exists
        let employeeDetails = null;
        if (user.role === 'employee' || user.role === 'hr') {
            const emp = await prisma.employees.findFirst({
                where: { user_id: user.id },
                include: { departments: true }
            });

            if (emp) {
                employeeDetails = {
                    ...emp,
                    department_name: emp.departments?.name
                };
            }
        }

        // Generate JWT token
        const token = jwt.sign(
            {
                userId: user.id,
                email: user.email,
                role: user.role
            },
            jwtConfig.secret,
            { expiresIn: jwtConfig.expiresIn }
        );

        // Log successful login
        await logAuthEvent(req, {
            event: 'LOGIN_SUCCESS',
            status: 'SUCCESS',
            user_id: user.id,
            method: 'PASSWORD',
            session_id: sessionId,
            metadata: {
                role: user.roles?.name || user.role,
                has_employee_profile: !!employeeDetails,
                password_expired: passwordExpired,
                days_until_expiry: daysUntilExpiry
            }
        });

        res.json({
            message: 'Login successful',
            token,
            user: {
                id: user.id,
                email: user.email,
                role: user.roles?.name || user.role, // Use role name from relation if available
                role_id: user.role_id,
                permissions: user.roles?.permissions || {}, // Return permissions
                employee: employeeDetails
            }
        });

    } catch (error) {
        console.error('Login error:', error);
        
        // Log error if we have user info
        if (user) {
            await logAuthEvent(req, {
                event: 'LOGIN_ATTEMPT',
                status: 'FAILURE',
                user_id: user.id,
                reason: `Server error: ${error.message}`,
                session_id: sessionId
            });
        }
        
        res.status(500).json({ error: 'Error logging in' });
    }
};

// Get current user profile
const getProfile = async (req, res) => {
    try {
        const userId = req.user.id;

        const user = await prisma.users.findUnique({
            where: { id: userId },
            include: {
                roles: true,
                employees: {
                    include: { departments: true }
                }
            }
        });

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Flatten structure to match previous response format if needed, or adapt frontend
        // Previous format had employee fields at top level of user object in some contexts, 
        // but here we return a structured object. 
        // The previous SQL query returned a flat object with user and employee fields mixed.
        // Let's reconstruct that flat structure to avoid breaking frontend.

        const employee = user.employees[0]; // One-to-many in schema but logic implies one-to-one usually

        const responseData = {
            id: user.id,
            email: user.email,
            role: user.roles?.name || user.role,
            role_id: user.role_id,
            permissions: user.roles?.permissions || {},
            created_at: user.created_at,
            employee_id: employee?.id,
            first_name: employee?.first_name,
            last_name: employee?.last_name,
            employee_code: employee?.employee_code,
            phone: employee?.phone,
            position: employee?.position,
            department_id: employee?.department_id,
            department_name: employee?.departments?.name,
            mfa_enabled: user?.mfa_enabled
        };

        res.json({ user: responseData });

    } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({ error: 'Error fetching profile' });
    }
};

// Update password
const updatePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        const userId = req.user.id;

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ error: 'Current and new passwords are required' });
        }

        // Get current user with employee info
        const user = await prisma.users.findUnique({
            where: { id: userId },
            include: {
                employees: {
                    select: { full_name: true, first_name: true, employee_code: true }
                }
            }
        });

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Verify current password
        const isValid = await bcrypt.compare(currentPassword, user.password);
        if (!isValid) {
            await logAuthEvent(req, {
                event: 'PASSWORD_CHANGE',
                status: 'FAILURE',
                user_id: userId,
                reason: 'Current password is incorrect'
            });
            return res.status(401).json({ error: 'Current password is incorrect' });
        }

        // Validate password complexity
        const complexityCheck = validatePasswordComplexity(newPassword);
        if (!complexityCheck.isValid) {
            return res.status(400).json({ 
                error: 'Password does not meet complexity requirements',
                details: complexityCheck.errors
            });
        }

        // Check if password matches user info
        const userInfoCheck = validatePasswordNotMatchesUserInfo(
            newPassword, 
            user.email, 
            user.employees?.[0]?.employee_code
        );
        if (!userInfoCheck.isValid) {
            return res.status(400).json({ 
                error: 'Password validation failed',
                details: userInfoCheck.errors
            });
        }

        // Hash new password to check against history
        const hashedPassword = await bcrypt.hash(newPassword, 10);

        // Check password history (last 3 passwords)
        const historyCheck = await checkPasswordHistory(userId, newPassword);
        if (!historyCheck.isValid) {
            return res.status(400).json({ error: historyCheck.error });
        }

        // Save current password to history before updating
        await savePasswordToHistory(userId, user.password);

        // Update password, clear must_change_password flag, and update password_changed_at
        await prisma.users.update({
            where: { id: userId },
            data: {
                password: hashedPassword,
                must_change_password: false,
                password_changed_at: new Date(),
                updated_at: new Date()
            }
        });

        // Log password change
        await logAuthEvent(req, {
            event: 'PASSWORD_CHANGED',
            status: 'SUCCESS',
            user_id: userId,
            method: 'PASSWORD_UPDATE'
        });

        // Send confirmation email
        const employeeName = user.employees?.[0]?.full_name || user.employees?.[0]?.first_name || 'User';
        sendPasswordChangeEmail(employeeName, user.email).catch(err => {
            console.error('Error sending password change email:', err);
        });

        res.json({ message: 'Password updated successfully' });

    } catch (error) {
        console.error('Update password error:', error);
        res.status(500).json({ error: 'Error updating password' });
    }
};

/**
 * Force change password (for first-time login)
 * Uses temporary token from login response
 */
const forceChangePassword = async (req, res) => {
    try {
        const { newPassword } = req.body;

        // Token is verified by middleware, purpose checked here
        if (req.user.purpose && req.user.purpose !== 'password_change') {
            return res.status(403).json({ error: 'Invalid token for password change' });
        }

        const userId = req.user.userId || req.user.id;

        if (!newPassword) {
            return res.status(400).json({ error: 'New password is required' });
        }

        // Get user with employee info
        const user = await prisma.users.findUnique({
            where: { id: userId },
            include: {
                employees: {
                    select: { full_name: true, first_name: true, employee_code: true }
                }
            }
        });

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Validate password complexity
        const complexityCheck = validatePasswordComplexity(newPassword);
        if (!complexityCheck.isValid) {
            return res.status(400).json({ 
                error: 'Password does not meet complexity requirements',
                details: complexityCheck.errors
            });
        }

        // Check if password matches user info
        const userInfoCheck = validatePasswordNotMatchesUserInfo(
            newPassword, 
            user.email, 
            user.employees?.[0]?.employee_code
        );
        if (!userInfoCheck.isValid) {
            return res.status(400).json({ 
                error: 'Password validation failed',
                details: userInfoCheck.errors
            });
        }

        // Hash new password to check against history
        const hashedPassword = await bcrypt.hash(newPassword, 10);

        // Check password history (last 3 passwords)
        const historyCheck = await checkPasswordHistory(userId, newPassword);
        if (!historyCheck.isValid) {
            return res.status(400).json({ error: historyCheck.error });
        }

        // Save current password to history before updating
        await savePasswordToHistory(userId, user.password);

        // Update password, clear must_change_password flag, and update password_changed_at
        await prisma.users.update({
            where: { id: userId },
            data: {
                password: hashedPassword,
                must_change_password: false,
                password_changed_at: new Date(),
                updated_at: new Date()
            }
        });

        // Log password change
        await logAuthEvent(req, {
            event: 'PASSWORD_CHANGED',
            status: 'SUCCESS',
            user_id: userId,
            method: 'FORCE_PASSWORD_CHANGE'
        });

        // Send confirmation email
        const employeeName = user.employees?.[0]?.full_name || user.employees?.[0]?.first_name || 'User';
        sendPasswordChangeEmail(employeeName, user.email).catch(err => {
            console.error('Error sending password change email:', err);
        });

        // Generate a new full-access token for the user
        const token = jwt.sign(
            {
                userId: user.id,
                email: user.email,
                role: user.role
            },
            jwtConfig.secret,
            { expiresIn: jwtConfig.expiresIn }
        );

        // Get employee details
        let employeeDetails = null;
        const emp = await prisma.employees.findFirst({
            where: { user_id: user.id },
            include: { departments: true }
        });

        if (emp) {
            employeeDetails = {
                ...emp,
                department_name: emp.departments?.name
            };
        }

        res.json({
            success: true,
            message: 'Password changed successfully! Welcome to Yesminds!',
            token,
            user: {
                id: user.id,
                email: user.email,
                role: user.role,
                employee: employeeDetails
            }
        });

    } catch (error) {
        console.error('Force change password error:', error);
        res.status(500).json({ error: 'Error changing password' });
    }
};

// Logout (client-side token removal, optional blacklist implementation)
const logout = async (req, res) => {
    res.json({ message: 'Logout successful' });
};

module.exports = {
    register,
    login,
    getProfile,
    updatePassword,
    forceChangePassword,
    logout
};
