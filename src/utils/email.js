const nodemailer = require('nodemailer');
require('dotenv').config();

// Create reusable transporter
const createTransporter = () => {
    const smtpUser = process.env.SMTP_USERNAME || process.env.SMTP_USER || '';
    const smtpPass = process.env.SMTP_PASSWORD || process.env.SMTP_PASS || '';
    
    // If no credentials, return null (emails won't be sent but app won't crash)
    if (!smtpUser || !smtpPass) {
        return null;
    }
    
    const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
        auth: {
            user: smtpUser,
            pass: smtpPass,
        },
        tls: {
            rejectUnauthorized: false
        }
    });
    
    // Verify connection configuration (async, don't block startup)
    transporter.verify((error, success) => {
        if (error) {
            console.log('Email configuration error:', error.message);
        } else {
            console.log('✅ Email server is ready to send messages');
        }
    });
    
    return transporter;
};

const transporter = createTransporter();

/**
 * Send password reset email
 */
const sendPasswordResetEmail = async (to, resetToken) => {
    if (!transporter) {
        console.warn('⚠️  Email service not configured. Password reset email not sent.');
        return { success: false, message: 'Email service not configured' };
    }
    
    const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password/${resetToken}`;
    const fromAddress = process.env.EMAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USERNAME || process.env.SMTP_USER || 'noreply@hrms.com';
    
    const mailOptions = {
        from: fromAddress,
        to,
        subject: 'Password Reset Request - HRMS',
        html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1976d2;">Password Reset Request</h2>
        <p>You requested to reset your password for your HRMS account.</p>
        <p>Click the button below to reset your password:</p>
        <div style="margin: 30px 0;">
          <a href="${resetUrl}" 
             style="background-color: #1976d2; color: white; padding: 12px 24px; 
                    text-decoration: none; border-radius: 4px; display: inline-block;">
            Reset Password
          </a>
        </div>
        <p>Or copy and paste this link into your browser:</p>
        <p style="color: #666; word-break: break-all;">${resetUrl}</p>
        <p style="margin-top: 30px; color: #666; font-size: 14px;">
          This link will expire in 1 hour.<br>
          If you didn't request this, please ignore this email.
        </p>
        <hr style="margin: 30px 0; border: none; border-top: 1px solid #eee;">
        <p style="color: #999; font-size: 12px;">
          HRMS - Human Resource Management System
        </p>
      </div>
    `,
        text: `
      Password Reset Request
      
      You requested to reset your password for your HRMS account.
      
      Click the link below to reset your password:
      ${resetUrl}
      
      This link will expire in 1 hour.
      If you didn't request this, please ignore this email.
    `,
    };

    try {
        const info = await transporter.sendMail(mailOptions);
        console.log('✅ Password reset email sent:', info.messageId);
        return { success: true, messageId: info.messageId };
    } catch (error) {
        console.error('❌ Error sending password reset email:', error.message);
        return { success: false, error: error.message };
    }
};

/**
 * Send MFA backup codes email
 */
const sendMFABackupCodes = async (to, backupCodes) => {
    if (!transporter) {
        console.warn('⚠️  Email service not configured. MFA backup codes email not sent.');
        return { success: false, message: 'Email service not configured' };
    }
    
    const fromAddress = process.env.EMAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USERNAME || process.env.SMTP_USER || 'noreply@hrms.com';
    const mailOptions = {
        from: fromAddress,
        to,
        subject: 'Your MFA Backup Codes - HRMS',
        html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1976d2;">Two-Factor Authentication Backup Codes</h2>
        <p>You have enabled two-factor authentication for your HRMS account.</p>
        <p>Here are your backup codes. Save them in a secure location:</p>
        <div style="background-color: #f5f5f5; padding: 20px; margin: 20px 0; border-radius: 4px;">
          <pre style="margin: 0; font-family: monospace; font-size: 14px;">${backupCodes.join('\n')}</pre>
        </div>
        <p style="color: #d32f2f; font-weight: bold;">⚠️ Important:</p>
        <ul style="color: #666;">
          <li>Each backup code can only be used once</li>
          <li>Store these codes in a secure location</li>
          <li>You can regenerate new codes from your account settings</li>
        </ul>
        <hr style="margin: 30px 0; border: none; border-top: 1px solid #eee;">
        <p style="color: #999; font-size: 12px;">
          HRMS - Human Resource Management System
        </p>
      </div>
    `,
        text: `
      Two-Factor Authentication Backup Codes
      
      You have enabled two-factor authentication for your HRMS account.
      
      Here are your backup codes. Save them in a secure location:
      
      ${backupCodes.join('\n')}
      
      Important:
      - Each backup code can only be used once
      - Store these codes in a secure location
      - You can regenerate new codes from your account settings
    `,
    };

    try {
        const info = await transporter.sendMail(mailOptions);
        console.log('✅ MFA backup codes email sent:', info.messageId);
        return { success: true, messageId: info.messageId };
    } catch (error) {
        console.error('❌ Error sending MFA backup codes email:', error.message);
        return { success: false, error: error.message };
    }
};

/**
 * Send welcome email
 */
const sendWelcomeEmail = async (to, name) => {
    if (!transporter) {
        console.warn('⚠️  Email service not configured. Welcome email not sent.');
        return { success: false, message: 'Email service not configured' };
    }
    
    const fromAddress = process.env.EMAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USERNAME || process.env.SMTP_USER || 'noreply@hrms.com';
    const mailOptions = {
        from: fromAddress,
        to,
        subject: 'Welcome to HRMS',
        html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1976d2;">Welcome to HRMS!</h2>
        <p>Hello ${name},</p>
        <p>Your account has been successfully created. You can now login to the HRMS portal.</p>
        <div style="margin: 30px 0;">
          <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/login" 
             style="background-color: #1976d2; color: white; padding: 12px 24px; 
                    text-decoration: none; border-radius: 4px; display: inline-block;">
            Login to HRMS
          </a>
        </div>
        <p style="margin-top: 30px; color: #666; font-size: 14px;">
          If you have any questions, please contact your HR department.
        </p>
        <hr style="margin: 30px 0; border: none; border-top: 1px solid #eee;">
        <p style="color: #999; font-size: 12px;">
          HRMS - Human Resource Management System
        </p>
      </div>
    `,
    };

    try {
        const info = await transporter.sendMail(mailOptions);
        console.log('✅ Welcome email sent:', info.messageId);
        return { success: true, messageId: info.messageId };
    } catch (error) {
        console.error('❌ Error sending welcome email:', error.message);
        return { success: false, error: error.message };
    }
};

module.exports = {
    sendPasswordResetEmail,
    sendMFABackupCodes,
    sendWelcomeEmail,
};
