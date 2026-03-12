-- =====================================================
-- HRMS DATABASE - COMPLETE INITIALIZATION SCRIPT
-- =====================================================
-- This single migration creates all tables, indexes,
-- constraints, and seeds default data for the HRMS system.
-- 
-- Run: npx prisma migrate deploy
-- Fresh Start: See commands at the end of this file
-- =====================================================

-- ==================== RBAC TABLES ====================

-- Permissions table - Available modules/resources
CREATE TABLE "permissions" (
    "id" SERIAL PRIMARY KEY,
    "name" VARCHAR(100) NOT NULL UNIQUE,
    "description" TEXT,
    "module" VARCHAR(100),
    "is_active" BOOLEAN DEFAULT true,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

-- Roles table - User roles with JSONB permissions
CREATE TABLE "roles" (
    "id" SERIAL PRIMARY KEY,
    "name" VARCHAR(50) NOT NULL UNIQUE,
    "description" TEXT,
    "permissions" JSONB DEFAULT '{}',
    "is_active" BOOLEAN DEFAULT true,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

-- ==================== USERS TABLE ====================

CREATE TABLE "users" (
    "id" SERIAL PRIMARY KEY,
    "email" VARCHAR(255) NOT NULL UNIQUE,
    "password" VARCHAR(255) NOT NULL,
    "role" VARCHAR(50) DEFAULT 'employee',
    "role_id" INTEGER REFERENCES "roles"("id") ON DELETE SET NULL,
    "is_active" BOOLEAN DEFAULT true,
    "must_change_password" BOOLEAN DEFAULT true,
    "password_changed_at" TIMESTAMP(6),
    "locked_until" TIMESTAMP(6),
    "failed_login_attempts" INTEGER DEFAULT 0,
    "mfa_enabled" BOOLEAN DEFAULT false,
    "mfa_secret" VARCHAR(255),
    "mfa_backup_codes" TEXT[],
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_users_role_id" ON "users"("role_id");

-- ==================== DEPARTMENTS TABLE ====================

CREATE TABLE "departments" (
    "id" SERIAL PRIMARY KEY,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "head_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "is_active" BOOLEAN DEFAULT true,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

-- ==================== TEAMS TABLE ====================

CREATE TABLE "teams" (
    "id" SERIAL PRIMARY KEY,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "department_id" INTEGER NOT NULL REFERENCES "departments"("id") ON DELETE NO ACTION,
    "manager_id" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE NO ACTION,
    "teamlead_id" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE NO ACTION,
    "is_active" BOOLEAN DEFAULT true,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_teams_department_id" ON "teams"("department_id");
CREATE INDEX "idx_teams_manager_id" ON "teams"("manager_id");
CREATE INDEX "idx_teams_teamlead_id" ON "teams"("teamlead_id");

-- ==================== EMPLOYEES TABLE ====================

CREATE TABLE "employees" (
    "id" SERIAL PRIMARY KEY,
    "user_id" INTEGER UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
    "employee_code" VARCHAR(50) NOT NULL UNIQUE,
    
    -- Personal Information
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "full_name" VARCHAR(255),
    "email" VARCHAR(255) NOT NULL UNIQUE,
    "phone" VARCHAR(20),
    "emergency_contact" VARCHAR(20),
    "date_of_birth" DATE,
    "gender" VARCHAR(20),
    "blood_group" VARCHAR(10),
    "marital_status" VARCHAR(20),
    "father_name" VARCHAR(100),
    
    -- Education
    "education_qualification" VARCHAR(255),
    
    -- Address Information
    "current_address" TEXT,
    "permanent_address" TEXT,
    "city" VARCHAR(100),
    "state" VARCHAR(100),
    "country" VARCHAR(100) DEFAULT 'India',
    "postal_code" VARCHAR(20),
    
    -- Identity Documents
    "aadhaar_number" VARCHAR(20),
    "pan_number" VARCHAR(20),
    "uan_number" VARCHAR(20),
    "esi_number" VARCHAR(20),
    
    -- Bank Details
    "bank_name" VARCHAR(100),
    "bank_account_number" VARCHAR(30),
    "bank_ifsc_code" VARCHAR(20),
    
    -- Document Paths (stored in employeesoftcopydetails folder)
    "pan_document" VARCHAR(500),
    "aadhaar_document" VARCHAR(500),
    "education_certificates" VARCHAR(500),
    "relieving_letter" VARCHAR(500),
    "passport_photo" VARCHAR(500),
     
    -- Employment Details
    "department_id" INTEGER REFERENCES "departments"("id") ON DELETE SET NULL,
    "team_id" INTEGER REFERENCES "teams"("id") ON DELETE SET NULL,
    "position" VARCHAR(100),
    "date_of_joining" DATE,
    "employment_type" VARCHAR(50),
    "salary" DECIMAL(10,2),
    "biometric_id" INTEGER UNIQUE,
    "reporting_manager_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    
    -- Status
    "is_active" BOOLEAN DEFAULT true,
    "profile_completed" BOOLEAN DEFAULT false,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_employees_department_id" ON "employees"("department_id");
CREATE INDEX "idx_employees_team_id" ON "employees"("team_id");
CREATE INDEX "idx_employees_user_id" ON "employees"("user_id");
CREATE INDEX "idx_employees_biometric_id" ON "employees"("biometric_id");
CREATE INDEX "idx_employees_reporting_manager_id" ON "employees"("reporting_manager_id");

-- ==================== ATTENDANCE TABLE ====================

CREATE TABLE "attendance" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER REFERENCES "employees"("id") ON DELETE CASCADE,
    "date" DATE NOT NULL,
    "check_in_time" TIMESTAMP(6),
    "check_out_time" TIMESTAMP(6),
    "status" VARCHAR(50) DEFAULT 'Present',
    "work_hours" DECIMAL(4,2),
    "notes" TEXT,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    UNIQUE("employee_id", "date")
);

CREATE INDEX "idx_attendance_date" ON "attendance"("date");
CREATE INDEX "idx_attendance_employee_id" ON "attendance"("employee_id");

-- ==================== LEAVES TABLE ====================

CREATE TABLE "leaves" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER REFERENCES "employees"("id") ON DELETE CASCADE,
    "leave_type" VARCHAR(50) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "total_days" DECIMAL(4,2) NOT NULL,
    "is_half_day" BOOLEAN DEFAULT false,
    "half_day_type" VARCHAR(20),
    "reason" TEXT,
    "status" VARCHAR(50) DEFAULT 'PENDING',
    "applied_to" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "approval_level" VARCHAR(50) DEFAULT 'manager_pending',
    "manager_approved_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "manager_approved_at" TIMESTAMP(6),
    "hr_approved_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "hr_approved_at" TIMESTAMP(6),
    "approved_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "approved_at" TIMESTAMP(6),
    "rejected_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "rejected_at" TIMESTAMP(6),
    "rejection_reason" TEXT,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_leaves_employee_id" ON "leaves"("employee_id");
CREATE INDEX IF NOT EXISTS "idx_leaves_status" ON "leaves"("status");
CREATE INDEX IF NOT EXISTS "idx_leaves_applied_to" ON "leaves"("applied_to");
CREATE INDEX IF NOT EXISTS "idx_leaves_approval_level" ON "leaves"("approval_level");
CREATE INDEX IF NOT EXISTS "idx_leaves_manager_approved_by" ON "leaves"("manager_approved_by");
CREATE INDEX IF NOT EXISTS "idx_leaves_hr_approved_by" ON "leaves"("hr_approved_by");

-- ==================== PASSWORD RESET TOKENS ====================

CREATE TABLE "password_reset_tokens" (
    "id" SERIAL PRIMARY KEY,
    "user_id" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "token" VARCHAR(255) NOT NULL UNIQUE,
    "expires_at" TIMESTAMP(6) NOT NULL,
    "used" BOOLEAN DEFAULT false,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_password_reset_token" ON "password_reset_tokens"("token");
CREATE INDEX "idx_password_reset_user_id" ON "password_reset_tokens"("user_id");

-- ==================== PASSWORD HISTORY TABLE ====================

CREATE TABLE "password_history" (
    "id" SERIAL PRIMARY KEY,
    "user_id" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "password_hash" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "fk_password_history_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "idx_password_history_user_id" ON "password_history"("user_id");
CREATE INDEX "idx_password_history_created_at" ON "password_history"("user_id", "created_at" DESC);

-- ==================== PAYROLL TABLES ====================

-- Enhanced Payroll Runs with Approval Workflow
CREATE TABLE "payroll_runs" (
    "id" SERIAL PRIMARY KEY,
    "month" VARCHAR(20) NOT NULL,
    "year" INTEGER NOT NULL,
    "total_payout" DECIMAL(15,2) DEFAULT 0,
    "total_gross" DECIMAL(15,2) DEFAULT 0,
    "total_employees" INTEGER DEFAULT 0,
    "working_days" INTEGER DEFAULT 0,
    "status" VARCHAR(20) DEFAULT 'DRAFT',
    "processed_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "approved_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "approved_at" TIMESTAMP(6),
    "rejection_reason" TEXT,
    "rejection_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "rejection_at" TIMESTAMP(6),
    "locked_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    UNIQUE("month", "year")
);

CREATE INDEX "idx_payroll_runs_status" ON "payroll_runs"("status");

-- Enhanced Payslips with Attendance/Leave Integration
CREATE TABLE "payslips" (
    "id" SERIAL PRIMARY KEY,
    "payroll_run_id" INTEGER REFERENCES "payroll_runs"("id") ON DELETE SET NULL,
    "employee_id" INTEGER REFERENCES "employees"("id") ON DELETE SET NULL,
    "basic_salary" DECIMAL(10,2),
    "hra" DECIMAL(10,2),
    "allowances" DECIMAL(10,2),
    "gross_salary" DECIMAL(10,2),
    "adjusted_gross" DECIMAL(10,2),
    "pf_deduction" DECIMAL(10,2),
    "esi_deduction" DECIMAL(10,2),
    "pt_deduction" DECIMAL(10,2),
    "tds_deduction" DECIMAL(10,2),
    "lop_deduction" DECIMAL(10,2) DEFAULT 0,
    "total_deductions" DECIMAL(10,2),
    "net_salary" DECIMAL(10,2),
    "payment_status" VARCHAR(20) DEFAULT 'Pending',
    "total_working_days" INTEGER DEFAULT 0,
    "present_days" INTEGER DEFAULT 0,
    "absent_days" INTEGER DEFAULT 0,
    "paid_leaves" DECIMAL(4,2) DEFAULT 0,
    "unpaid_leaves" DECIMAL(4,2) DEFAULT 0,
    "half_day_leaves" DECIMAL(4,2) DEFAULT 0,
    "calculation_details" JSONB,
    "generated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_payslips_employee_id" ON "payslips"("employee_id");
CREATE INDEX "idx_payslips_payroll_run_id" ON "payslips"("payroll_run_id");

-- Enhanced Salary Structures with Versioning
CREATE TABLE "salary_structures" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER UNIQUE REFERENCES "employees"("id") ON DELETE SET NULL,
    "basic_salary" DECIMAL(10,2) NOT NULL,
    "hra" DECIMAL(10,2) DEFAULT 0,
    "conveyance" DECIMAL(10,2) DEFAULT 0,
    "medical_allowance" DECIMAL(10,2) DEFAULT 0,
    "special_allowance" DECIMAL(10,2) DEFAULT 0,
    "effective_from" DATE,
    "effective_to" DATE,
    "version" INTEGER DEFAULT 1,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_salary_structures_employee_effective" ON "salary_structures"("employee_id", "effective_from");

-- Enhanced Statutory Rules with JSON Configuration
CREATE TABLE "statutory_rules" (
    "id" SERIAL PRIMARY KEY,
    "rule_name" VARCHAR(100) NOT NULL UNIQUE,
    "rule_type" VARCHAR(50),
    "value" DECIMAL(15,4),
    "configuration" JSONB,
    "state" VARCHAR(100),
    "description" TEXT,
    "is_active" BOOLEAN DEFAULT true,
    "effective_from" DATE,
    "effective_to" DATE,
    "updated_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_statutory_rules_type" ON "statutory_rules"("rule_type");
CREATE INDEX "idx_statutory_rules_state" ON "statutory_rules"("state");
CREATE INDEX "idx_statutory_rules_active" ON "statutory_rules"("is_active");

-- Employee Payroll Profiles
CREATE TABLE "employee_payroll_profiles" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER NOT NULL UNIQUE REFERENCES "employees"("id") ON DELETE CASCADE,
    "salary_structure_id" INTEGER,
    "tax_regime" VARCHAR(20) DEFAULT 'NEW',
    "pf_opted_in" BOOLEAN DEFAULT true,
    "esi_applicable" BOOLEAN DEFAULT true,
    "exemptions" JSONB DEFAULT '{}',
    "previous_employment_tds" DECIMAL(10,2) DEFAULT 0,
    "effective_from" DATE,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_employee_payroll_profiles_employee_id" ON "employee_payroll_profiles"("employee_id");

-- Payroll Approvals - Multi-level Approval Workflow
CREATE TABLE "payroll_approvals" (
    "id" SERIAL PRIMARY KEY,
    "payroll_run_id" INTEGER NOT NULL REFERENCES "payroll_runs"("id") ON DELETE CASCADE,
    "approval_level" VARCHAR(50) NOT NULL,
    "approver_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "status" VARCHAR(20) NOT NULL,
    "comments" TEXT,
    "approved_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_payroll_approvals_payroll_run_id" ON "payroll_approvals"("payroll_run_id");
CREATE INDEX "idx_payroll_approvals_status" ON "payroll_approvals"("status");
CREATE INDEX "idx_payroll_approvals_level" ON "payroll_approvals"("approval_level");

-- Tax Year Summaries - For Form 16 Generation
CREATE TABLE "tax_year_summaries" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE,
    "financial_year" VARCHAR(10) NOT NULL,
    "total_gross_salary" DECIMAL(12,2) DEFAULT 0,
    "total_taxable_income" DECIMAL(12,2) DEFAULT 0,
    "total_tds_deducted" DECIMAL(12,2) DEFAULT 0,
    "hra_exemption" DECIMAL(12,2) DEFAULT 0,
    "section_80c" DECIMAL(12,2) DEFAULT 0,
    "section_80d" DECIMAL(12,2) DEFAULT 0,
    "other_exemptions" JSONB DEFAULT '{}',
    "form16_generated" BOOLEAN DEFAULT false,
    "form16_generated_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    UNIQUE("employee_id", "financial_year")
);

CREATE INDEX "idx_tax_year_summaries_employee_id" ON "tax_year_summaries"("employee_id");
CREATE INDEX "idx_tax_year_summaries_financial_year" ON "tax_year_summaries"("financial_year");

-- Payroll Audit Logs
CREATE TABLE "payroll_audit_logs" (
    "id" SERIAL PRIMARY KEY,
    "payroll_run_id" INTEGER REFERENCES "payroll_runs"("id") ON DELETE SET NULL,
    "employee_id" INTEGER REFERENCES "employees"("id") ON DELETE SET NULL,
    "action" VARCHAR(50) NOT NULL,
    "changed_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "changes" JSONB,
    "comments" TEXT,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_payroll_audit_logs_payroll_run_id" ON "payroll_audit_logs"("payroll_run_id");
CREATE INDEX "idx_payroll_audit_logs_employee_id" ON "payroll_audit_logs"("employee_id");
CREATE INDEX "idx_payroll_audit_logs_action" ON "payroll_audit_logs"("action");
CREATE INDEX "idx_payroll_audit_logs_created_at" ON "payroll_audit_logs"("created_at");

-- ==================== ENGAGEMENT TABLES ====================

CREATE TABLE "surveys" (
    "id" SERIAL PRIMARY KEY,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN DEFAULT true,
    "created_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "survey_questions" (
    "id" SERIAL PRIMARY KEY,
    "survey_id" INTEGER REFERENCES "surveys"("id") ON DELETE CASCADE,
    "question_text" TEXT NOT NULL,
    "type" VARCHAR(50) DEFAULT 'rating',
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "survey_responses" (
    "id" SERIAL PRIMARY KEY,
    "survey_id" INTEGER REFERENCES "surveys"("id") ON DELETE CASCADE,
    "employee_id" INTEGER REFERENCES "employees"("id") ON DELETE SET NULL,
    "answers" JSONB NOT NULL,
    "submitted_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "employee_feedback" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER REFERENCES "employees"("id") ON DELETE SET NULL,
    "category" VARCHAR(50) NOT NULL,
    "message" TEXT NOT NULL,
    "is_anonymous" BOOLEAN DEFAULT false,
    "status" VARCHAR(50) DEFAULT 'Pending',
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

-- ==================== BIOMETRIC SYSTEM TABLES ====================

-- Biometric Sessions - Main attendance tracking
CREATE TABLE "biometric_sessions" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE,
    "date" DATE NOT NULL,
    "login" TIMESTAMP(6),
    "logout" TIMESTAMP(6),
    "total_worked_minutes" INTEGER DEFAULT 0,
    "overtime_minutes" INTEGER DEFAULT 0,
    "is_overnight_shift" BOOLEAN DEFAULT false,
    "auto_closed" BOOLEAN DEFAULT false,
    "status" VARCHAR(50) DEFAULT 'present',
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    UNIQUE("employee_id", "date")
);

CREATE INDEX "idx_biometric_sessions_date" ON "biometric_sessions"("date");
CREATE INDEX "idx_biometric_sessions_employee_id" ON "biometric_sessions"("employee_id");
CREATE INDEX "idx_biometric_sessions_logout" ON "biometric_sessions"("logout");

-- Biometric Breaks
CREATE TABLE "biometric_breaks" (
    "id" SERIAL PRIMARY KEY,
    "session_id" INTEGER NOT NULL REFERENCES "biometric_sessions"("id") ON DELETE CASCADE,
    "start_time" TIMESTAMP(6) NOT NULL,
    "end_time" TIMESTAMP(6),
    "auto_created" BOOLEAN DEFAULT false,
    "reason" VARCHAR(255),
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_biometric_breaks_session_id" ON "biometric_breaks"("session_id");

-- Biometric Session Logs
CREATE TABLE "biometric_session_logs" (
    "id" SERIAL PRIMARY KEY,
    "session_id" INTEGER NOT NULL REFERENCES "biometric_sessions"("id") ON DELETE CASCADE,
    "action" VARCHAR(50) NOT NULL,
    "timestamp" TIMESTAMP(6) NOT NULL,
    "details" TEXT,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_biometric_session_logs_session_id" ON "biometric_session_logs"("session_id");

-- Biometric Logs - Raw punch data
CREATE TABLE "biometric_logs" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER REFERENCES "employees"("id") ON DELETE SET NULL,
    "event" INTEGER,
    "timestamp" TIMESTAMP(6) NOT NULL,
    "raw_data" TEXT,
    "device_id" VARCHAR(100),
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_biometric_logs_employee_id" ON "biometric_logs"("employee_id");
CREATE INDEX "idx_biometric_logs_timestamp" ON "biometric_logs"("timestamp");

-- ==================== BIOMETRIC PERFORMANCE IMPROVEMENTS ====================
-- Unique constraint to prevent duplicate punches
CREATE UNIQUE INDEX "unique_biometric_punch" 
ON "biometric_logs"("employee_id", "timestamp", "device_id")
WHERE "employee_id" IS NOT NULL AND "device_id" IS NOT NULL;

-- Composite index for active session queries (employee_id, login, logout)
CREATE INDEX "idx_sessions_employee_login_logout" 
ON "biometric_sessions"("employee_id", "login", "logout")
WHERE "logout" IS NULL;

-- Composite index for date range queries with employee filter
CREATE INDEX "idx_sessions_employee_date" 
ON "biometric_sessions"("employee_id", "date" DESC, "login" DESC);

-- Composite index for biometric_logs queries (employee_id, timestamp)
CREATE INDEX "idx_logs_employee_timestamp" 
ON "biometric_logs"("employee_id", "timestamp" DESC);

-- Composite index for cleanup operations (logout, login)
CREATE INDEX "idx_sessions_logout_login" 
ON "biometric_sessions"("logout", "login")
WHERE "logout" IS NULL;

-- Index for device_id lookups in biometric_logs
CREATE INDEX "idx_logs_device_id" 
ON "biometric_logs"("device_id");

-- Partial index for active sessions only (faster queries)
CREATE INDEX "idx_sessions_active_employee_date" 
ON "biometric_sessions"("employee_id", "date")
WHERE "logout" IS NULL;

-- Partial index for completed sessions (for reporting)
CREATE INDEX "idx_sessions_completed_date" 
ON "biometric_sessions"("date", "employee_id")
WHERE "logout" IS NOT NULL;

-- ==================== ROSTER TABLES ====================

CREATE TABLE "employee_rosters" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER NOT NULL UNIQUE REFERENCES "employees"("id") ON DELETE CASCADE,
    "name" VARCHAR(255) NOT NULL,
    "pseudo_name" VARCHAR(255),
    "department" VARCHAR(255),
    "is_active" BOOLEAN DEFAULT true,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_employee_rosters_employee_id" ON "employee_rosters"("employee_id");

CREATE TABLE "roster_schedules" (
    "id" SERIAL PRIMARY KEY,
    "roster_id" INTEGER NOT NULL REFERENCES "employee_rosters"("id") ON DELETE CASCADE,
    "day" VARCHAR(20) NOT NULL,
    "date" DATE,
    "shift_start" VARCHAR(20),
    "shift_end" VARCHAR(20),
    "is_week_off" BOOLEAN DEFAULT false,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_roster_schedules_roster_id" ON "roster_schedules"("roster_id");
CREATE INDEX "idx_roster_schedules_day" ON "roster_schedules"("day");

-- ==================== LOGIN LOGS TABLE ====================

-- Login Logs - Comprehensive authentication event logging for security monitoring
-- Note: email field removed for privacy - only user_id is stored
CREATE TABLE "login_logs" (
    "id" SERIAL PRIMARY KEY,
    
    -- User Identification (email removed for privacy)
    "user_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    
    -- Event Information
    "event" VARCHAR(50) NOT NULL,  -- LOGIN_ATTEMPT, LOGIN_SUCCESS, MFA_ENABLED, MFA_DISABLED, PASSWORD_CHANGED, etc.
    "status" VARCHAR(20) NOT NULL, -- SUCCESS, FAILURE
    "method" VARCHAR(50),          -- TOTP, BACKUP_CODE, PASSWORD, etc.
    
    -- Network & Device Information
    "ip_address" VARCHAR(45),       -- IPv4 or IPv6
    "user_agent" TEXT,             -- Full browser/device user agent
    "device" VARCHAR(255),          -- Parsed device info (e.g., "Chrome / Windows")
    "browser" VARCHAR(100),         -- Browser name
    "os" VARCHAR(100),              -- Operating system
    "device_type" VARCHAR(50),      -- desktop, mobile, tablet
    
    -- Location Information (optional, can be populated via IP geolocation)
    "country" VARCHAR(100),
    "region" VARCHAR(100),
    "city" VARCHAR(100),
    "latitude" DECIMAL(10, 8),
    "longitude" DECIMAL(11, 8),
    
    -- Security & Context
    "session_id" VARCHAR(255),     -- Session identifier
    "attempt_count" INTEGER DEFAULT 1, -- Number of attempts in this session
    "risk_score" INTEGER DEFAULT 0,    -- Calculated risk score (0-100)
    "alert_type" VARCHAR(50),       -- BRUTE_FORCE, SUSPICIOUS_IP, MULTIPLE_FAILURES, etc.
    "reason" TEXT,                  -- Failure reason or additional context
    
    -- MFA Specific Fields
    "mfa_required" BOOLEAN DEFAULT false,
    "mfa_method" VARCHAR(50),       -- TOTP, BACKUP_CODE, SMS, EMAIL
    
    -- Timestamps
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    
    -- Additional Metadata (JSONB for flexibility)
    "metadata" JSONB DEFAULT '{}'    -- Additional context, custom fields
);

-- Create indexes for login_logs performance
CREATE INDEX "idx_login_logs_user_id" ON "login_logs"("user_id");
CREATE INDEX "idx_login_logs_event" ON "login_logs"("event");
CREATE INDEX "idx_login_logs_status" ON "login_logs"("status");
CREATE INDEX "idx_login_logs_ip_address" ON "login_logs"("ip_address");
CREATE INDEX "idx_login_logs_created_at" ON "login_logs"("created_at");
CREATE INDEX "idx_login_logs_session_id" ON "login_logs"("session_id");
CREATE INDEX "idx_login_logs_alert_type" ON "login_logs"("alert_type");

-- Composite index for common queries (user + time range)
CREATE INDEX "idx_login_logs_user_created" ON "login_logs"("user_id", "created_at" DESC);

-- Composite index for security monitoring (IP + time)
CREATE INDEX "idx_login_logs_ip_created" ON "login_logs"("ip_address", "created_at" DESC);

-- Index for event type queries
CREATE INDEX "idx_login_logs_event_status" ON "login_logs"("event", "status");

-- ==================== COMPANY CALENDAR TABLE ====================

CREATE TABLE "company_calendar" (
    "id" SERIAL PRIMARY KEY,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "date" DATE NOT NULL,
    "is_holiday" BOOLEAN DEFAULT true,
    "leave_type" VARCHAR(50),
    "created_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "updated_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "idx_company_calendar_date" ON "company_calendar"("date");
CREATE INDEX "idx_company_calendar_is_holiday" ON "company_calendar"("is_holiday");
CREATE INDEX "idx_company_calendar_leave_type" ON "company_calendar"("leave_type");

-- ==================== EMPLOYEE LEAVE BALANCES TABLE ====================

CREATE TABLE IF NOT EXISTS "employee_leave_balances" (
    "id" SERIAL PRIMARY KEY,
    "employee_id" INTEGER NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE,
    "leave_type" VARCHAR(50) NOT NULL,
    "year" INTEGER NOT NULL,
    
    -- Balance Tracking
    "allocated" DECIMAL(5,2) DEFAULT 0,
    "used" DECIMAL(5,2) DEFAULT 0,
    "pending" DECIMAL(5,2) DEFAULT 0,
    "available" DECIMAL(5,2) DEFAULT 0,
    
    -- Metadata
    "last_calculated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE("employee_id", "leave_type", "year")
);

CREATE INDEX IF NOT EXISTS "idx_employee_leave_balances_employee_id" ON "employee_leave_balances"("employee_id");
CREATE INDEX IF NOT EXISTS "idx_employee_leave_balances_leave_type" ON "employee_leave_balances"("leave_type");
CREATE INDEX IF NOT EXISTS "idx_employee_leave_balances_year" ON "employee_leave_balances"("year");
CREATE INDEX IF NOT EXISTS "idx_employee_leave_balances_employee_year" ON "employee_leave_balances"("employee_id", "year");

-- ==================== LEAVE POLICIES TABLE ====================

CREATE TABLE IF NOT EXISTS "leave_policies" (
    "id" SERIAL PRIMARY KEY,
    
    -- Core Identification
    "leave_type" VARCHAR(50) NOT NULL UNIQUE,
    "display_name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    
    -- Status & Category
    "is_active" BOOLEAN DEFAULT true,
    "category" VARCHAR(50) DEFAULT 'PAID',
    
    -- Configuration (JSONB for flexibility)
    "policy_config" JSONB NOT NULL DEFAULT '{}',
    
    -- Audit Fields
    "created_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "updated_by" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for Performance
CREATE INDEX IF NOT EXISTS "idx_leave_policies_leave_type" ON "leave_policies"("leave_type");
CREATE INDEX IF NOT EXISTS "idx_leave_policies_is_active" ON "leave_policies"("is_active");
CREATE INDEX IF NOT EXISTS "idx_leave_policies_category" ON "leave_policies"("category");

-- GIN Index for JSONB queries (enables fast JSONB queries)
CREATE INDEX IF NOT EXISTS "idx_leave_policies_config" ON "leave_policies" USING GIN ("policy_config");

-- =====================================================
-- SEED DEFAULT DATA
-- =====================================================

-- Insert default permissions
INSERT INTO "permissions" ("name", "description", "module") VALUES
    ('users', 'User management', 'System'),
    ('employees', 'Employee management', 'HR'),
    ('departments', 'Department management', 'HR'),
    ('leaves', 'Leave management', 'HR'),
    ('leave_policies', 'Leave policy management', 'HR'),
    ('attendance', 'Attendance management', 'HR'),
    ('payroll', 'Payroll management', 'Finance'),
    ('biometric', 'Biometric system', 'HR'),
    ('timesheet', 'Timesheet management', 'HR'),
    ('roster', 'Roster management', 'HR'),
    ('surveys', 'Survey management', 'Engagement'),
    ('feedback', 'Feedback management', 'Engagement'),
    ('roles', 'Role management', 'System'),
    ('permissions', 'Permission management', 'System');

-- Insert default roles (admin, hr, manager, employee)
INSERT INTO "roles" ("name", "description", "permissions") VALUES
    ('admin', 'System Administrator with full access', '{
        "users": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "employees": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "departments": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "leaves": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "leave_policies": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "attendance": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "payroll": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "biometric": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "timesheet": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "roster": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "surveys": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "feedback": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "roles": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "permissions": {"create": true, "read": true, "update": true, "delete": true, "manage": true}
    }'),
    ('hr', 'HR Manager - Can create employee users only', '{
        "users": {"create": true, "read": true, "update": true, "delete": false, "manage": false},
        "employees": {"create": true, "read": true, "update": true, "delete": false, "manage": true},
        "departments": {"create": true, "read": true, "update": true, "delete": false, "manage": true},
        "leaves": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "leave_policies": {"create": true, "read": true, "update": true, "delete": false, "manage": true},
        "attendance": {"create": true, "read": true, "update": true, "delete": false, "manage": true},
        "payroll": {"create": true, "read": true, "update": true, "delete": false, "manage": true},
        "biometric": {"create": false, "read": true, "update": false, "delete": false, "manage": true},
        "timesheet": {"create": false, "read": true, "update": false, "delete": false, "manage": true},
        "roster": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "surveys": {"create": true, "read": true, "update": true, "delete": true, "manage": true},
        "feedback": {"create": false, "read": true, "update": true, "delete": false, "manage": true},
        "roles": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "permissions": {"create": false, "read": true, "update": false, "delete": false, "manage": false}
    }'),
    ('manager', 'Manager - Can approve/reject leave requests for team members', '{
        "users": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "employees": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "departments": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "leaves": {"create": false, "read": true, "update": true, "delete": false, "manage": true},
        "leave_policies": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "attendance": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "payroll": {"create": false, "read": false, "update": false, "delete": false, "manage": false},
        "biometric": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "timesheet": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "roster": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "surveys": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "feedback": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "roles": {"create": false, "read": false, "update": false, "delete": false, "manage": false},
        "permissions": {"create": false, "read": false, "update": false, "delete": false, "manage": false}
    }'),
    ('employee', 'Regular employee with limited access', '{
        "users": {"create": false, "read": false, "update": false, "delete": false, "manage": false},
        "employees": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "departments": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "leaves": {"create": true, "read": true, "update": true, "delete": false, "manage": false},
        "attendance": {"create": true, "read": true, "update": false, "delete": false, "manage": false},
        "payroll": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "biometric": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "timesheet": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "roster": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "surveys": {"create": false, "read": true, "update": false, "delete": false, "manage": false},
        "feedback": {"create": true, "read": true, "update": false, "delete": false, "manage": false},
        "roles": {"create": false, "read": false, "update": false, "delete": false, "manage": false},
        "permissions": {"create": false, "read": false, "update": false, "delete": false, "manage": false}
    }');

-- Insert default statutory rules (Enhanced with JSON configuration support)
INSERT INTO "statutory_rules" ("rule_name", "rule_type", "value", "description", "configuration") VALUES
    ('PF_EMPLOYEE_RATE', 'PF', 0.1200, 'Employee PF contribution rate (12%)', NULL),
    ('PF_EMPLOYER_RATE', 'PF', 0.1200, 'Employer PF contribution rate (12%)', NULL),
    ('PF_WAGE_LIMIT', 'PF', 15000.0000, 'Maximum wage ceiling for PF calculation', NULL),
    ('PF_APPLY_ON', 'PF', 0, 'PF calculation basis: 0=Basic, 1=Gross', NULL),
    ('ESI_EMPLOYEE_RATE', 'ESI', 0.0075, 'Employee ESI contribution rate (0.75%)', NULL),
    ('ESI_EMPLOYER_RATE', 'ESI', 0.0325, 'Employer ESI contribution rate (3.25%)', NULL),
    ('ESI_WAGE_LIMIT', 'ESI', 21000.0000, 'ESI applicable if gross salary <= this limit', NULL),
    ('PROFESSIONAL_TAX', 'PT', 0, 'Professional Tax calculation (state-specific slabs)', '{
        "default_slabs": [
            {"from": 0, "to": 5000, "amount": 0},
            {"from": 5001, "to": 10000, "amount": 150},
            {"from": 10001, "to": 15000, "amount": 175},
            {"from": 15001, "to": null, "amount": 200}
        ],
        "states": {
            "Karnataka": {
                "slabs": [
                    {"from": 0, "to": 10000, "amount": 0},
                    {"from": 10001, "to": 15000, "amount": 150},
                    {"from": 15001, "to": null, "amount": 200}
                ]
            },
            "Maharashtra": {
                "slabs": [
                    {"from": 0, "to": 5000, "amount": 0},
                    {"from": 5001, "to": 10000, "amount": 150},
                    {"from": 10001, "to": 15000, "amount": 175},
                    {"from": 15001, "to": null, "amount": 200}
                ]
            },
            "Tamil Nadu": {
                "slabs": [
                    {"from": 0, "to": 21000, "amount": 0},
                    {"from": 21001, "to": null, "amount": 250}
                ]
            }
        }
    }'::jsonb),
    ('TDS_CALCULATION', 'TDS', 0, 'TDS calculation with tax slabs for Old and New regimes', '{
        "standard_deduction": 50000,
        "new": {
            "standard_deduction": 50000,
            "tax_slabs": [
                {"from": 0, "to": 300000, "rate": 0},
                {"from": 300001, "to": 700000, "rate": 5},
                {"from": 700001, "to": 1000000, "rate": 10},
                {"from": 1000001, "to": 1200000, "rate": 15},
                {"from": 1200001, "to": 1500000, "rate": 20},
                {"from": 1500001, "to": null, "rate": 30}
            ]
        },
        "old": {
            "standard_deduction": 50000,
            "tax_slabs": [
                {"from": 0, "to": 250000, "rate": 0},
                {"from": 250001, "to": 500000, "rate": 5},
                {"from": 500001, "to": 1000000, "rate": 20},
                {"from": 1000001, "to": null, "rate": 30}
            ]
        }
    }'::jsonb);

-- ==================== SEED LEAVE POLICIES ====================

-- 1. Casual Leave (CL)
INSERT INTO "leave_policies" ("leave_type", "display_name", "description", "is_active", "category", "policy_config") VALUES
('CL', 'Casual Leave', 'Casual leave for personal work and emergencies', true, 'PAID', '{
    "credit_timing": "monthly",
    "credit_schedule": "month_end",
    "monthly_accrual_rate": 0.5,
    "yearly_quota": 6,
    "prorated_for_mid_year_joiners": true,
    "max_balance": 6,
    "min_balance": 0,
    "carry_forward_enabled": false,
    "max_carry_forward": null,
    "carry_forward_expiry_months": null,
    "eligibility": {"min_service_months": 0, "gender_restriction": null, "one_time_only": false, "requires_approval": true, "auto_approve": false, "lock_until_eligible": false},
    "lop_settings": {"lop_allowed": true, "lop_calculation_method": "daily", "payroll_impact": true},
    "year_end_processing": {"reset_to_zero": true, "lapse_unused": true, "encashment_allowed": false, "encashment_rate": null}
}'::jsonb);

-- 2. Sick Leave (SL)
INSERT INTO "leave_policies" ("leave_type", "display_name", "description", "is_active", "category", "policy_config") VALUES
('SL', 'Sick Leave', 'Leave for illness and medical emergencies', true, 'PAID', '{
    "credit_timing": "monthly",
    "credit_schedule": "month_end",
    "monthly_accrual_rate": 0.5,
    "yearly_quota": 6,
    "prorated_for_mid_year_joiners": true,
    "max_balance": 6,
    "min_balance": 0,
    "carry_forward_enabled": false,
    "max_carry_forward": null,
    "carry_forward_expiry_months": null,
    "eligibility": {"min_service_months": 0, "gender_restriction": null, "one_time_only": false, "requires_approval": true, "auto_approve": false, "lock_until_eligible": false},
    "lop_settings": {"lop_allowed": true, "lop_calculation_method": "daily", "payroll_impact": true},
    "year_end_processing": {"reset_to_zero": true, "lapse_unused": true, "encashment_allowed": false, "encashment_rate": null}
}'::jsonb);

-- 3. Earned Leave (EL)
INSERT INTO "leave_policies" ("leave_type", "display_name", "description", "is_active", "category", "policy_config") VALUES
('EL', 'Earned Leave', 'Earned leave accrued monthly, available after 12 months of service', true, 'PAID', '{
    "credit_timing": "monthly",
    "credit_schedule": "month_end",
    "monthly_accrual_rate": 1.0,
    "yearly_quota": 12,
    "prorated_for_mid_year_joiners": true,
    "max_balance": 24,
    "min_balance": 0,
    "carry_forward_enabled": true,
    "max_carry_forward": 24,
    "carry_forward_expiry_months": null,
    "eligibility": {"min_service_months": 12, "gender_restriction": null, "one_time_only": false, "requires_approval": true, "auto_approve": false, "lock_until_eligible": true},
    "lop_settings": {"lop_allowed": false, "lop_calculation_method": "daily", "payroll_impact": false},
    "year_end_processing": {"reset_to_zero": false, "lapse_unused": false, "encashment_allowed": true, "encashment_rate": 1.0}
}'::jsonb);

-- 4. Maternity Leave (ML)
INSERT INTO "leave_policies" ("leave_type", "display_name", "description", "is_active", "category", "policy_config") VALUES
('ML', 'Maternity Leave', 'Maternity leave for female employees, 26 weeks', true, 'PAID', '{
    "credit_timing": "annual",
    "credit_schedule": "on_demand",
    "monthly_accrual_rate": 0,
    "yearly_quota": 182,
    "prorated_for_mid_year_joiners": false,
    "max_balance": 182,
    "min_balance": 0,
    "carry_forward_enabled": false,
    "max_carry_forward": null,
    "carry_forward_expiry_months": null,
    "eligibility": {"min_service_months": 12, "gender_restriction": "female", "one_time_only": true, "requires_approval": true, "auto_approve": false, "lock_until_eligible": false},
    "lop_settings": {"lop_allowed": false, "lop_calculation_method": "daily", "payroll_impact": false},
    "year_end_processing": {"reset_to_zero": true, "lapse_unused": true, "encashment_allowed": false, "encashment_rate": null}
}'::jsonb);

-- 5. Paternity Leave (PL)
INSERT INTO "leave_policies" ("leave_type", "display_name", "description", "is_active", "category", "policy_config") VALUES
('PL', 'Paternity Leave', 'Paternity leave for new fathers, 7 consecutive days within 15 days of childbirth', true, 'PAID', '{
    "credit_timing": "annual",
    "credit_schedule": "on_demand",
    "monthly_accrual_rate": 0,
    "yearly_quota": 7,
    "prorated_for_mid_year_joiners": false,
    "max_balance": 7,
    "min_balance": 0,
    "carry_forward_enabled": false,
    "max_carry_forward": null,
    "carry_forward_expiry_months": null,
    "eligibility": {"min_service_months": 0, "gender_restriction": "male", "one_time_only": true, "requires_approval": true, "auto_approve": false, "lock_until_eligible": false},
    "lop_settings": {"lop_allowed": false, "lop_calculation_method": "daily", "payroll_impact": false},
    "year_end_processing": {"reset_to_zero": true, "lapse_unused": true, "encashment_allowed": false, "encashment_rate": null}
}'::jsonb);

-- 6. Wedding Leave (WL)
INSERT INTO "leave_policies" ("leave_type", "display_name", "description", "is_active", "category", "policy_config") VALUES
('WL', 'Wedding Leave', 'Special leave for employee wedding, requires wedding invite and 1 month advance notice', true, 'PAID', '{
    "credit_timing": "annual",
    "credit_schedule": "year_start",
    "monthly_accrual_rate": 0,
    "yearly_quota": 7,
    "prorated_for_mid_year_joiners": false,
    "max_balance": 7,
    "min_balance": 0,
    "carry_forward_enabled": false,
    "max_carry_forward": null,
    "carry_forward_expiry_months": null,
    "eligibility": {"min_service_months": 6, "gender_restriction": null, "one_time_only": true, "requires_approval": true, "auto_approve": false, "lock_until_eligible": false},
    "lop_settings": {"lop_allowed": false, "lop_calculation_method": "daily", "payroll_impact": false},
    "year_end_processing": {"reset_to_zero": true, "lapse_unused": true, "encashment_allowed": false, "encashment_rate": null}
}'::jsonb);

-- 7. Menstrual Leave
INSERT INTO "leave_policies" ("leave_type", "display_name", "description", "is_active", "category", "policy_config") VALUES
('MENSTRUAL', 'Menstrual Leave', '1 day per month for female employees, no approval required', true, 'PAID', '{
    "credit_timing": "monthly",
    "credit_schedule": "month_start",
    "monthly_accrual_rate": 1.0,
    "yearly_quota": 12,
    "prorated_for_mid_year_joiners": true,
    "max_balance": 1,
    "min_balance": 0,
    "carry_forward_enabled": false,
    "max_carry_forward": null,
    "carry_forward_expiry_months": null,
    "eligibility": {"min_service_months": 0, "gender_restriction": "female", "one_time_only": false, "requires_approval": false, "auto_approve": true, "lock_until_eligible": false},
    "lop_settings": {"lop_allowed": false, "lop_calculation_method": "daily", "payroll_impact": false},
    "year_end_processing": {"reset_to_zero": true, "lapse_unused": true, "encashment_allowed": false, "encashment_rate": null}
}'::jsonb);

-- 8. National & Festival Holidays (NH/FH) - Informational
INSERT INTO "leave_policies" ("leave_type", "display_name", "description", "is_active", "category", "policy_config") VALUES
('NH_FH', 'National & Festival Holidays', 'National and festival holidays, requires prior approval for planning', true, 'INFORMATIONAL', '{
    "credit_timing": "annual",
    "credit_schedule": "year_start",
    "monthly_accrual_rate": 0,
    "yearly_quota": 10,
    "prorated_for_mid_year_joiners": false,
    "max_balance": 10,
    "min_balance": 0,
    "carry_forward_enabled": false,
    "max_carry_forward": null,
    "carry_forward_expiry_months": null,
    "eligibility": {"min_service_months": 0, "gender_restriction": null, "one_time_only": false, "requires_approval": true, "auto_approve": false, "lock_until_eligible": false},
    "lop_settings": {"lop_allowed": false, "lop_calculation_method": "daily", "payroll_impact": false},
    "year_end_processing": {"reset_to_zero": true, "lapse_unused": true, "encashment_allowed": false, "encashment_rate": null}
}'::jsonb);

-- =====================================================
-- COMMANDS TO RUN FRESH
-- =====================================================
-- 
-- Option 1: Drop and recreate database (PostgreSQL)
-- ------------------------------------------------
-- psql -U postgres -c "DROP DATABASE IF EXISTS hrms_db;"
-- psql -U postgres -c "CREATE DATABASE hrms_db;"
-- cd D:\HRMS\backend_hrms
-- npx prisma migrate deploy
-- 
-- Option 2: Using Prisma reset (easier)
-- ------------------------------------------------
-- cd D:\HRMS\backend_hrms
-- npx prisma migrate reset --force
--
-- This will:
--   1. Drop the database
--   2. Create the database
--   3. Apply all migrations
--   4. Run seed if configured
-- =====================================================

