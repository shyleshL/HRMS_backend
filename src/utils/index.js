/**
 * Utils Index
 * Central export for all utility modules
 */

const email = require('./email');
const location = require('./location');

module.exports = {
    ...email,
    ...location
};

