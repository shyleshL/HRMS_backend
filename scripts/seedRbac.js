/**
 * RBAC Seed Script
 * 
 * Seeds default roles and permissions into the database
 * Run: node scripts/seedRbac.js
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// Role hierarchy: admin > hr > employee
// This determines what roles a user can assign/create
const roleHierarchy = {
    admin: 3,    // Can create/manage all roles
    hr: 2,       // Can only create employee users
    employee: 1  // Cannot create users
};

// Default permissions (modules)
const defaultPermissions = [
    { name: 'users', description: 'User management', module: 'System' },
    { name: 'employees', description: 'Employee management', module: 'HR' },
    { name: 'departments', description: 'Department management', module: 'HR' },
    { name: 'teams', description: 'Team management', module: 'HR' },
    { name: 'leaves', description: 'Leave management', module: 'HR' },
    { name: 'leave_policies', description: 'Leave policy management', module: 'HR' },
    { name: 'attendance', description: 'Attendance management', module: 'HR' },
    { name: 'payroll', description: 'Payroll management', module: 'Finance' },
    { name: 'biometric', description: 'Biometric system', module: 'HR' },
    { name: 'timesheet', description: 'Timesheet management', module: 'HR' },
    { name: 'roster', description: 'Roster management', module: 'HR' },
    { name: 'surveys', description: 'Survey management', module: 'Engagement' },
    { name: 'feedback', description: 'Feedback management', module: 'Engagement' },
    { name: 'roles', description: 'Role management', module: 'System' },
    { name: 'permissions', description: 'Permission management', module: 'System' },
    { name: 'teams', description: 'Teams management', module: 'System' }

];

// Default roles with permissions (admin, hr, manager, employee)
const defaultRoles = [
    {
        name: 'admin',
        description: 'System Administrator with full access',
        permissions: {
            users: { create: true, read: true, update: true, delete: true, manage: true },
            employees: { create: true, read: true, update: true, delete: true, manage: true },
            departments: { create: true, read: true, update: true, delete: true, manage: true },
            teams: { create: true, read: true, update: true, delete: true, manage: true },
            leaves: { create: true, read: true, update: true, delete: true, manage: true },
            leave_policies: { create: true, read: true, update: true, delete: true, manage: true },
            attendance: { create: true, read: true, update: true, delete: true, manage: true },
            payroll: { create: true, read: true, update: true, delete: true, manage: true },
            biometric: { create: true, read: true, update: true, delete: true, manage: true },
            timesheet: { create: true, read: true, update: true, delete: true, manage: true },
            roster: { create: true, read: true, update: true, delete: true, manage: true },
            surveys: { create: true, read: true, update: true, delete: true, manage: true },
            feedback: { create: true, read: true, update: true, delete: true, manage: true },
            roles: { create: true, read: true, update: true, delete: true, manage: true },
            permissions: { create: true, read: true, update: true, delete: true, manage: true },
            teams: { create: true, read: true, update: true, delete: true, manage: true }
        }
    },
    {
        name: 'hr',
        description: 'HR Manager - Can create employee users only',
        permissions: {
            users: { create: true, read: true, update: true, delete: false, manage: false },  // Can create employee users only (enforced in controller)
            employees: { create: true, read: true, update: true, delete: false, manage: true },
            departments: { create: true, read: true, update: true, delete: false, manage: true },
            teams: { create: true, read: true, update: true, delete: false, manage: true },
            leaves: { create: true, read: true, update: true, delete: true, manage: true },
            leave_policies: { create: true, read: true, update: true, delete: false, manage: true },
            attendance: { create: true, read: true, update: true, delete: false, manage: true },
            payroll: { create: true, read: true, update: true, delete: false, manage: true },
            biometric: { create: false, read: true, update: false, delete: false, manage: true },
            timesheet: { create: false, read: true, update: false, delete: false, manage: true },
            roster: { create: true, read: true, update: true, delete: true, manage: true },
            surveys: { create: true, read: true, update: true, delete: true, manage: true },
            feedback: { create: false, read: true, update: true, delete: false, manage: true },
            roles: { create: false, read: true, update: false, delete: false, manage: false },
            permissions: { create: false, read: true, update: false, delete: false, manage: false }
        }
    },
    {
        name: 'manager',
        description: 'Manager - Can approve/reject leave requests for team members',
        permissions: {
            users: { create: false, read: true, update: false, delete: false, manage: false },
            employees: { create: false, read: true, update: false, delete: false, manage: false },
            departments: { create: false, read: true, update: false, delete: false, manage: false },
            teams: { create: false, read: true, update: false, delete: false, manage: false },
            leaves: { create: false, read: true, update: true, delete: false, manage: true },
            leave_policies: { create: false, read: true, update: false, delete: false, manage: false },
            attendance: { create: false, read: true, update: false, delete: false, manage: false },
            payroll: { create: false, read: false, update: false, delete: false, manage: false },
            biometric: { create: false, read: true, update: false, delete: false, manage: false },
            timesheet: { create: false, read: true, update: false, delete: false, manage: false },
            roster: { create: false, read: true, update: false, delete: false, manage: false },
            surveys: { create: false, read: true, update: false, delete: false, manage: false },
            feedback: { create: false, read: true, update: false, delete: false, manage: false },
            roles: { create: false, read: false, update: false, delete: false, manage: false },
            permissions: { create: false, read: false, update: false, delete: false, manage: false }
        }
    },
    {
        name: 'employee',
        description: 'Regular employee with limited access',
        permissions: {
            users: { create: false, read: false, update: false, delete: false, manage: false },
            employees: { create: false, read: true, update: false, delete: false, manage: false },
            departments: { create: false, read: true, update: false, delete: false, manage: false },
            teams: { create: false, read: true, update: false, delete: false, manage: false },
            leaves: { create: true, read: true, update: true, delete: false, manage: false },
            leave_policies: { create: false, read: true, update: false, delete: false, manage: false },
            attendance: { create: true, read: true, update: false, delete: false, manage: false },
            payroll: { create: false, read: true, update: false, delete: false, manage: false },
            biometric: { create: false, read: true, update: false, delete: false, manage: false },
            timesheet: { create: false, read: true, update: false, delete: false, manage: false },
            roster: { create: false, read: true, update: false, delete: false, manage: false },
            surveys: { create: false, read: true, update: false, delete: false, manage: false },
            feedback: { create: true, read: true, update: false, delete: false, manage: false },
            roles: { create: false, read: false, update: false, delete: false, manage: false },
            permissions: { create: false, read: false, update: false, delete: false, manage: false }
        }
    }
];

async function seedRbac() {
    console.log('🌱 Starting RBAC seed...');
    
    try {
        // Remove payroll_admin role if exists
        console.log('\n🗑️  Removing payroll_admin role if exists...');
        const payrollAdmin = await prisma.roles.findUnique({ where: { name: 'payroll_admin' } });
        if (payrollAdmin) {
            // Update any users with this role to employee
            await prisma.users.updateMany({
                where: { role_id: payrollAdmin.id },
                data: { role: 'employee', role_id: null }
            });
            await prisma.roles.delete({ where: { name: 'payroll_admin' } });
            console.log('  ✅ Removed payroll_admin role');
        }
        
        // Seed permissions
        console.log('\n📋 Seeding permissions...');
        for (const perm of defaultPermissions) {
            const existing = await prisma.permissions.findUnique({
                where: { name: perm.name }
            });
            
            if (!existing) {
                await prisma.permissions.create({ data: perm });
                console.log(`  ✅ Created permission: ${perm.name}`);
            } else {
                console.log(`  ⏭️  Permission already exists: ${perm.name}`);
            }
        }
        
        // Seed roles
        console.log('\n👥 Seeding roles...');
        for (const role of defaultRoles) {
            const existing = await prisma.roles.findUnique({
                where: { name: role.name }
            });
            
            if (!existing) {
                await prisma.roles.create({ data: role });
                console.log(`  ✅ Created role: ${role.name}`);
            } else {
                // Update permissions if role exists
                await prisma.roles.update({
                    where: { name: role.name },
                    data: { permissions: role.permissions, description: role.description }
                });
                console.log(`  🔄 Updated role: ${role.name}`);
            }
        }
        
        // Link existing users to roles
        console.log('\n🔗 Linking existing users to roles...');
        const users = await prisma.users.findMany({
            where: { role_id: null }
        });
        
        for (const user of users) {
            let roleName = user.role || 'employee';
            // If role doesn't exist in our 4 roles, default to employee
            if (!['admin', 'hr', 'manager', 'employee'].includes(roleName)) {
                roleName = 'employee';
            }
            
            const role = await prisma.roles.findUnique({
                where: { name: roleName }
            });
            
            if (role) {
                await prisma.users.update({
                    where: { id: user.id },
                    data: { role_id: role.id, role: roleName }
                });
                console.log(`  ✅ Linked user ${user.email} to role: ${roleName}`);
            }
        }
        
        console.log('\n✨ RBAC seed completed successfully!');
        
        // Print summary
        const permCount = await prisma.permissions.count();
        const roleCount = await prisma.roles.count();
        const linkedUsers = await prisma.users.count({ where: { role_id: { not: null } } });
        
        console.log('\n📊 Summary:');
        console.log(`   Permissions: ${permCount}`);
        console.log(`   Roles: ${roleCount}`);
        console.log(`   Users linked to roles: ${linkedUsers}`);
        
    } catch (error) {
        console.error('❌ Error seeding RBAC:', error);
        throw error;
    } finally {
        await prisma.$disconnect();
    }
}

// Run if executed directly
if (require.main === module) {
    seedRbac()
        .then(() => process.exit(0))
        .catch((e) => {
            console.error(e);
            process.exit(1);
        });
}

module.exports = { seedRbac, defaultPermissions, defaultRoles, roleHierarchy };
