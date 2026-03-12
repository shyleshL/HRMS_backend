/**
 * Email Service
 * 
 * Handles sending various types of emails including:
 * - Welcome emails for new employees
 * - Password reset emails
 * - Notification emails
 */

const { getTransporter, emailConfig } = require('../config/email');

/**
 * Send email with error handling
 */
const sendEmail = async (mailOptions) => {
    const transporter = getTransporter();
    
    if (!transporter) {
        console.log('📧 Email would be sent to:', mailOptions.to);
        console.log('   Subject:', mailOptions.subject);
        return { success: false, message: 'Email service not configured' };
    }

    try {
        // Use SMTP_FROM or company email as sender
        const fromAddress = emailConfig.from || emailConfig.company.email;
        const info = await transporter.sendMail({
            from: `"${emailConfig.company.name} HR" <${fromAddress}>`,
            ...mailOptions
        });
        
        console.log('✅ Email sent successfully:', info.messageId);
        return { success: true, messageId: info.messageId };
    } catch (error) {
        console.error('❌ Error sending email:', error.message);
        console.error('   Details:', error);
        return { success: false, error: error.message };
    }
};

/**
 * Generate Welcome Email HTML Template
 */
const generateWelcomeEmailHTML = (employeeName, email, password, loginUrl) => {
    const companyName = emailConfig.company.name;
    const companyWebsite = emailConfig.company.website;
    
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Welcome to ${companyName}!</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f4f4f4;">
    <table role="presentation" style="width: 100%; border-collapse: collapse;">
        <tr>
            <td style="padding: 40px 0;">
                <table role="presentation" style="width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 10px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
                    <!-- Header -->
                    <tr>
                        <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 40px; text-align: center; border-radius: 10px 10px 0 0;">
                            <h1 style="color: #ffffff; margin: 0; font-size: 32px; font-weight: 600;">
                                🎉 Welcome to the ${companyName} Family! 🎉
                            </h1>
                        </td>
                    </tr>
                    
                    <!-- Content -->
                    <tr>
                        <td style="padding: 40px;">
                            <!-- Greeting -->
                            <h2 style="color: #333333; margin: 0 0 20px 0; font-size: 24px;">
                                Hello ${employeeName}! 👋
                            </h2>
                            
                            <p style="color: #555555; font-size: 16px; line-height: 1.6; margin: 0 0 20px 0;">
                                We are absolutely <strong>thrilled</strong> to have you join our amazing team! 🚀
                            </p>
                            
                            <p style="color: #555555; font-size: 16px; line-height: 1.6; margin: 0 0 20px 0;">
                                At <strong>${companyName}</strong>, we believe in creating an environment where every team member can thrive, 
                                innovate, and make a real difference. You're not just joining a company – you're becoming part of a 
                                family that's passionate about excellence and growth!
                            </p>
                            
                            <p style="color: #555555; font-size: 16px; line-height: 1.6; margin: 0 0 30px 0;">
                                ✨ <em>Get ready for an exciting journey ahead!</em> ✨
                            </p>
                            
                            <!-- Credentials Box -->
                            <div style="background-color: #f8f9fa; border: 2px solid #667eea; border-radius: 8px; padding: 25px; margin: 30px 0;">
                                <h3 style="color: #667eea; margin: 0 0 15px 0; font-size: 18px;">
                                    🔐 Your Login Credentials
                                </h3>
                                
                                <table role="presentation" style="width: 100%;">
                                    <tr>
                                        <td style="padding: 8px 0; color: #666666; font-size: 14px; width: 140px;">
                                            <strong>Email Address:</strong>
                                        </td>
                                        <td style="padding: 8px 0;">
                                            <code style="background-color: #e9ecef; padding: 5px 12px; border-radius: 4px; font-size: 14px; color: #495057;">
                                                ${email}
                                            </code>
                                        </td>
                                    </tr>
                                    <tr>
                                        <td style="padding: 8px 0; color: #666666; font-size: 14px;">
                                            <strong>Default Password:</strong>
                                        </td>
                                        <td style="padding: 8px 0;">
                                            <code style="background-color: #fff3cd; padding: 5px 12px; border-radius: 4px; font-size: 14px; color: #856404; font-weight: bold;">
                                                ${password}
                                            </code>
                                        </td>
                                    </tr>
                                </table>
                            </div>
                            
                            <!-- Important Notice -->
                            <div style="background-color: #fff3cd; border-left: 4px solid #ffc107; padding: 15px 20px; margin: 25px 0; border-radius: 0 8px 8px 0;">
                                <p style="color: #856404; margin: 0; font-size: 14px;">
                                    <strong>⚠️ Important:</strong> For security purposes, you will be required to 
                                    <strong>change your password immediately</strong> upon your first login.
                                </p>
                            </div>
                            
                            <!-- CTA Button -->
                            <div style="text-align: center; margin: 35px 0;">
                                <a href="${loginUrl}" style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; padding: 15px 40px; text-decoration: none; border-radius: 30px; font-size: 16px; font-weight: 600; box-shadow: 0 4px 15px rgba(102, 126, 234, 0.4);">
                                    🚀 Login to Your Account
                                </a>
                            </div>
                            
                            <!-- Next Steps -->
                            <div style="background-color: #e8f5e9; border-radius: 8px; padding: 20px; margin: 25px 0;">
                                <h4 style="color: #2e7d32; margin: 0 0 12px 0;">📋 What's Next?</h4>
                                <ul style="color: #555555; margin: 0; padding-left: 20px; font-size: 14px; line-height: 1.8;">
                                    <li>Login with the credentials above</li>
                                    <li>Set a new secure password</li>
                                    <li>Complete your profile information</li>
                                    <li>Upload required documents</li>
                                    <li>Start exploring the HRMS portal!</li>
                                </ul>
                            </div>
                            
                            <p style="color: #555555; font-size: 16px; line-height: 1.6; margin: 25px 0 10px 0;">
                                We can't wait to see all the amazing things you'll accomplish with us! 🌟
                            </p>
                            
                            <p style="color: #555555; font-size: 16px; line-height: 1.6; margin: 0;">
                                Welcome aboard!<br>
                                <strong style="color: #667eea;">The ${companyName} HR Team</strong>
                            </p>
                        </td>
                    </tr>
                    
                    <!-- Footer -->
                    <tr>
                        <td style="background-color: #f8f9fa; padding: 25px 40px; text-align: center; border-radius: 0 0 10px 10px;">
                            <p style="color: #999999; font-size: 12px; margin: 0 0 10px 0;">
                                This is an automated message from the ${companyName} HRMS Portal.<br>
                                Please do not reply directly to this email.
                            </p>
                            <p style="color: #999999; font-size: 12px; margin: 0;">
                                © ${new Date().getFullYear()} ${companyName}. All rights reserved.<br>
                                <a href="${companyWebsite}" style="color: #667eea; text-decoration: none;">${companyWebsite}</a>
                            </p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
    `;
};

/**
 * Generate Welcome Email Plain Text
 */
const generateWelcomeEmailText = (employeeName, email, password, loginUrl) => {
    const companyName = emailConfig.company.name;
    
    return `
🎉 WELCOME TO THE ${companyName.toUpperCase()} FAMILY! 🎉

Hello ${employeeName}!

We are absolutely thrilled to have you join our amazing team!

At ${companyName}, we believe in creating an environment where every team member can thrive, innovate, and make a real difference. You're not just joining a company – you're becoming part of a family that's passionate about excellence and growth!

✨ Get ready for an exciting journey ahead! ✨

──────────────────────────────────────
🔐 YOUR LOGIN CREDENTIALS
──────────────────────────────────────
Email Address: ${email}
Default Password: ${password}
──────────────────────────────────────

⚠️ IMPORTANT: For security purposes, you will be required to change your password immediately upon your first login.

Login here: ${loginUrl}

📋 WHAT'S NEXT?
• Login with the credentials above
• Set a new secure password
• Complete your profile information
• Upload required documents
• Start exploring the HRMS portal!

We can't wait to see all the amazing things you'll accomplish with us! 🌟

Welcome aboard!
The ${companyName} HR Team

────────────────────────────────────────────
This is an automated message from the ${companyName} HRMS Portal.
Please do not reply directly to this email.
© ${new Date().getFullYear()} ${companyName}. All rights reserved.
    `;
};

/**
 * Send Welcome Email to New Employee
 * 
 * @param {string} employeeName - Full name of the employee
 * @param {string} email - Employee's email address
 * @param {string} password - Default password (plain text)
 * @param {string} loginUrl - URL to login page
 */
const sendWelcomeEmail = async (employeeName, email, password, loginUrl = '') => {
    const companyName = emailConfig.company.name;
    const companyWebsite = emailConfig.company.website;
    
    // Default login URL if not provided
    const finalLoginUrl = loginUrl || `${companyWebsite}/login`;
    
    const mailOptions = {
        to: email,
        subject: `🎉 Welcome to ${companyName}! Your Journey Begins Here`,
        text: generateWelcomeEmailText(employeeName, email, password, finalLoginUrl),
        html: generateWelcomeEmailHTML(employeeName, email, password, finalLoginUrl)
    };
    
    return await sendEmail(mailOptions);
};

/**
 * Send Password Change Confirmation Email
 */
const sendPasswordChangeEmail = async (employeeName, email) => {
    const companyName = emailConfig.company.name;
    
    const mailOptions = {
        to: email,
        subject: `✅ Password Changed Successfully - ${companyName}`,
        text: `
Hello ${employeeName},

Your password has been changed successfully.

If you did not make this change, please contact the HR team immediately.

Best regards,
${companyName} HR Team
        `,
        html: `
<!DOCTYPE html>
<html>
<head>
    <title>Password Changed</title>
</head>
<body style="font-family: 'Segoe UI', sans-serif; background-color: #f4f4f4; padding: 40px;">
    <div style="max-width: 500px; margin: 0 auto; background: white; border-radius: 10px; padding: 40px; text-align: center;">
        <h2 style="color: #28a745;">✅ Password Changed Successfully</h2>
        <p style="color: #555;">Hello <strong>${employeeName}</strong>,</p>
        <p style="color: #555;">Your password has been changed successfully.</p>
        <p style="color: #dc3545; font-size: 14px;">
            If you did not make this change, please contact the HR team immediately.
        </p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
        <p style="color: #999; font-size: 12px;">${companyName} HR Team</p>
    </div>
</body>
</html>
        `
    };
    
    return await sendEmail(mailOptions);
};

module.exports = {
    sendEmail,
    sendWelcomeEmail,
    sendPasswordChangeEmail
};

