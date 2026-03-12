/**
 * Comprehensive Seed Script
 * 
 * Seeds:
 * - 4 Roles (admin, hr, manager, employee) - via seedRbac
 * - 4 Users with specific credentials
 * - Leave Policies (CL, SL, EL)
 * - Department
 * - Employee with manager as reporting manager
 * 
 * Run: node scripts/seedData.js
 * Or: npm run seed
 */

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { seedRbac } = require('./seedRbac');
require('dotenv').config();

const prisma = new PrismaClient();

async function seedData() {
    try {
        console.log('🌱 Starting comprehensive database seeding...\n');

        // Step 1: Seed RBAC (Roles and Permissions)
        console.log('📋 Step 1: Seeding RBAC (Roles & Permissions)...');
        await seedRbac();
        console.log('✅ RBAC seeded\n');

        // Step 2: Get or create roles
        console.log('👥 Step 2: Verifying roles exist...');
        const adminRole = await prisma.roles.findUnique({ where: { name: 'admin' } });
        const hrRole = await prisma.roles.findUnique({ where: { name: 'hr' } });
        const managerRole = await prisma.roles.findUnique({ where: { name: 'manager' } });
        const employeeRole = await prisma.roles.findUnique({ where: { name: 'employee' } });

        if (!adminRole || !hrRole || !managerRole || !employeeRole) {
            throw new Error('Roles not found. Please run seedRbac first.');
        }
        console.log('✅ All roles verified\n');

        // Step 3: Create or update users with specific credentials
        console.log('👤 Step 3: Creating users...');
        
        const usersData = [
            {
                email: 'admin@hrms.com',
                password: 'Admin@123',
                role: 'admin',
                roleId: adminRole.id,
                firstName: 'Admin',
                lastName: 'User',
                position: 'System Administrator'
            },
            {
                email: 'hr@hrms.com',
                password: 'hr@1235',
                role: 'hr',
                roleId: hrRole.id,
                firstName: 'HR',
                lastName: 'Manager',
                position: 'HR Manager'
            },
            {
                email: 'manager@hrms.com',
                password: 'Manager@123',
                role: 'manager',
                roleId: managerRole.id,
                firstName: 'Manager',
                lastName: 'User',
                position: 'Team Manager'
            },
            {
                email: 'employee@hrms.com',
                password: 'Employee@123',
                role: 'employee',
                roleId: employeeRole.id,
                firstName: 'Employee',
                lastName: 'User',
                position: 'Software Developer'
            }
        ];

        const createdUsers = {};
        for (const userData of usersData) {
            const hashedPassword = await bcrypt.hash(userData.password, 10);
            
            // Check if user exists
            const existingUser = await prisma.users.findUnique({
                where: { email: userData.email }
            });

            if (existingUser) {
                // Update existing user
                await prisma.users.update({
                    where: { id: existingUser.id },
                    data: {
                        password: hashedPassword,
                        role: userData.role,
                        role_id: userData.roleId,
                        is_active: true,
                        must_change_password: false
                    }
                });
                createdUsers[userData.role] = existingUser;
                console.log(`  🔄 Updated user: ${userData.email}`);
            } else {
                // Create new user
                const user = await prisma.users.create({
                    data: {
                        email: userData.email,
                        password: hashedPassword,
                        role: userData.role,
                        role_id: userData.roleId,
                        is_active: true,
                        must_change_password: false
                    }
                });
                createdUsers[userData.role] = user;
                console.log(`  ✅ Created user: ${userData.email}`);
            }
        }
        console.log('✅ Users created/updated\n');

        // Step 4: Create Department
        console.log('🏢 Step 4: Creating department...');
        let department = await prisma.departments.findFirst({
            where: { name: 'Engineering' }
        });

        if (!department) {
            department = await prisma.departments.create({
                data: {
                    name: 'Engineering',
                    description: 'Software Development and IT Department',
                    head_id: createdUsers.manager.id, // Manager is department head
                    is_active: true
                }
            });
            console.log(`  ✅ Created department: ${department.name}`);
        } else {
            // Update department head
            await prisma.departments.update({
                where: { id: department.id },
                data: { head_id: createdUsers.manager.id }
            });
            console.log(`  🔄 Updated department: ${department.name}`);
        }
        console.log('✅ Department ready\n');

        // Step 5: Create Leave Policies (CL, SL, EL)
        console.log('📝 Step 5: Creating leave policies...');
        
        const leavePolicies = [
            {
                leave_type: 'CL',
                display_name: 'Casual Leave',
                description: 'Casual Leave for personal work',
                category: 'PAID',
                is_active: true,
                policy_config: {
                    max_days_per_year: 12,
                    max_consecutive_days: 3,
                    requires_approval: true,
                    carry_forward: false,
                    min_advance_notice_days: 1
                },
                created_by: createdUsers.admin.id
            },
            {
                leave_type: 'SL',
                display_name: 'Sick Leave',
                description: 'Sick Leave for medical reasons',
                category: 'PAID',
                is_active: true,
                policy_config: {
                    max_days_per_year: 12,
                    max_consecutive_days: 5,
                    requires_approval: true,
                    carry_forward: false,
                    requires_medical_certificate: true,
                    min_advance_notice_days: 0
                },
                created_by: createdUsers.admin.id
            },
            {
                leave_type: 'EL',
                display_name: 'Earned Leave',
                description: 'Earned Leave / Privilege Leave',
                category: 'PAID',
                is_active: true,
                policy_config: {
                    max_days_per_year: 15,
                    max_consecutive_days: 10,
                    requires_approval: true,
                    carry_forward: true,
                    max_carry_forward_days: 30,
                    min_advance_notice_days: 7
                },
                created_by: createdUsers.admin.id
            }
        ];

        for (const policy of leavePolicies) {
            const existing = await prisma.leave_policies.findUnique({
                where: { leave_type: policy.leave_type }
            });

            if (existing) {
                await prisma.leave_policies.update({
                    where: { leave_type: policy.leave_type },
                    data: {
                        display_name: policy.display_name,
                        description: policy.description,
                        category: policy.category,
                        is_active: policy.is_active,
                        policy_config: policy.policy_config,
                        updated_by: createdUsers.admin.id,
                        updated_at: new Date()
                    }
                });
                console.log(`  🔄 Updated leave policy: ${policy.display_name}`);
            } else {
                await prisma.leave_policies.create({
                    data: policy
                });
                console.log(`  ✅ Created leave policy: ${policy.display_name}`);
            }
        }
        console.log('✅ Leave policies created/updated\n');

        // Step 6: Create Employee and link Manager as Reporting Manager
        console.log('👔 Step 6: Creating employee with reporting manager...');
        
        // Check if employee record exists
        let employee = await prisma.employees.findUnique({
            where: { user_id: createdUsers.employee.id }
        });

        if (!employee) {
            // Create employee record
            employee = await prisma.employees.create({
                data: {
                    user_id: createdUsers.employee.id,
                    employee_code: 'EMP001',
                    first_name: createdUsers.employee.role === 'employee' ? 'Employee' : 'Employee',
                    last_name: 'User',
                    full_name: 'Employee User',
                    email: 'employee@hrms.com',
                    department_id: department.id,
                    position: 'Software Developer',
                    date_of_joining: new Date(),
                    employment_type: 'Full-time',
                    salary: 50000.00,
                    reporting_manager_id: createdUsers.manager.id, // Link manager as reporting manager
                    is_active: true,
                    profile_completed: true
                }
            });
            console.log(`  ✅ Created employee: ${employee.employee_code}`);
        } else {
            // Update employee with manager
            employee = await prisma.employees.update({
                where: { id: employee.id },
                data: {
                    department_id: department.id,
                    reporting_manager_id: createdUsers.manager.id,
                    is_active: true
                }
            });
            console.log(`  🔄 Updated employee: ${employee.employee_code}`);
        }

        // Also create employee record for manager (so manager can have profile)
        let managerEmployee = await prisma.employees.findUnique({
            where: { user_id: createdUsers.manager.id }
        });

        if (!managerEmployee) {
            managerEmployee = await prisma.employees.create({
                data: {
                    user_id: createdUsers.manager.id,
                    employee_code: 'MGR001',
                    first_name: 'Manager',
                    last_name: 'User',
                    full_name: 'Manager User',
                    email: 'manager@hrms.com',
                    department_id: department.id,
                    position: 'Team Manager',
                    date_of_joining: new Date(),
                    employment_type: 'Full-time',
                    salary: 80000.00,
                    is_active: true,
                    profile_completed: true
                }
            });
            console.log(`  ✅ Created manager employee record: ${managerEmployee.employee_code}`);
        }
        console.log('✅ Employee setup completed\n');

        // Summary
        console.log('\n🎉 Database seeding completed successfully!\n');
        console.log('📋 Login Credentials:');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('👑 Admin:');
        console.log('   Email: admin@hrms.com');
        console.log('   Password: Admin@123');
        console.log('');
        console.log('👔 HR:');
        console.log('   Email: hr@hrms.com');
        console.log('   Password: hr@1235');
        console.log('');
        console.log('👨‍💼 Manager:');
        console.log('   Email: manager@hrms.com');
        console.log('   Password: Manager@123');
        console.log('');
        console.log('👤 Employee:');
        console.log('   Email: employee@hrms.com');
        console.log('   Password: Employee@123');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
        console.log('📊 Summary:');
        console.log(`   ✅ Roles: 4 (admin, hr, manager, employee)`);
        console.log(`   ✅ Users: 4`);
        console.log(`   ✅ Department: 1 (Engineering)`);
        console.log(`   ✅ Leave Policies: 3 (CL, SL, EL)`);
        console.log(`   ✅ Employee: 1 (with manager as reporting manager)`);
        console.log('\n✨ You can now test the leave management flow!');
        console.log('   Employee can apply for leave → Manager can approve/reject\n');

    } catch (error) {
        console.error('❌ Error seeding database:', error);
        throw error;
    } finally {
        await prisma.$disconnect();
    }
}

// Run if executed directly
if (require.main === module) {
    seedData()
        .then(() => process.exit(0))
        .catch((e) => {
            console.error(e);
            process.exit(1);
        });
}

module.exports = { seedData };
