/**
 * Config Index
 * Central export for all configuration modules
 */

const prisma = require('./prisma');
const database = require('./database');
const jwt = require('./jwt');
const logger = require('./logger');

module.exports = {
    prisma,
    database,
    jwt,
    logger
};

