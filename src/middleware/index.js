/**
 * Middleware Index
 * Central export for all middleware modules
 */

const auth = require('./auth');
const errorHandler = require('./errorHandler');

module.exports = {
    ...auth,
    errorHandler
};

