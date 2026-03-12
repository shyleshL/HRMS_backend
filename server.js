/**
 * HRMS Backend Server Entry Point
 * 
 * This file serves as the entry point for the application.
 * The Express app configuration is in src/app.js
 */

require('dotenv').config();

const app = require('./src/app');

const PORT = process.env.PORT || 5000;

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`\n🚀 HRMS Server running on port ${PORT}`);
        console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
        console.log(`🔗 API URL: http://localhost:${PORT}`);
    });
}

module.exports = app;
