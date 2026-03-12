/**
 * Email Configuration
 * 
 * Configure SMTP settings for sending emails
 * Uses environment variables for security
 */

const nodemailer = require('nodemailer');

// Email configuration from environment variables
// Supports multiple naming conventions for flexibility
const emailConfig = {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
    auth: {
        user: process.env.SMTP_USERNAME || process.env.SMTP_USER || '',
        pass: process.env.SMTP_PASSWORD || process.env.SMTP_PASS || ''
    },
    from: process.env.EMAIL_FROM || process.env.SMTP_FROM || process.env.COMPANY_EMAIL || 'hr@yesminds.com',
    // Company details
    company: {
        name: process.env.COMPANY_NAME || 'Yesminds',
        email: process.env.EMAIL_FROM || process.env.COMPANY_EMAIL || process.env.SMTP_FROM || 'hr@yesminds.com',
        website: process.env.COMPANY_WEBSITE || 'https://yesminds.com',
        logo: process.env.COMPANY_LOGO || ''
    }
};

// Create transporter
const createTransporter = () => {
    // If no SMTP credentials, return null (emails won't be sent but app won't crash)
    if (!emailConfig.auth.user || !emailConfig.auth.pass) {
        console.warn('⚠️  Email credentials not configured. Emails will not be sent.');
        console.warn('   Set SMTP_USERNAME (or SMTP_USER) and SMTP_PASSWORD environment variables to enable emails.');
        return null;
    }

    console.log(`📧 Configuring email: ${emailConfig.host}:${emailConfig.port} as ${emailConfig.auth.user}`);

    return nodemailer.createTransport({
        host: emailConfig.host,
        port: emailConfig.port,
        secure: emailConfig.secure,
        auth: emailConfig.auth,
        tls: {
            rejectUnauthorized: false
        }
    });
};

// Singleton transporter
let transporter = null;

const getTransporter = () => {
    if (!transporter) {
        transporter = createTransporter();
    }
    return transporter;
};

module.exports = {
    emailConfig,
    getTransporter
};

