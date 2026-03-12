module.exports = {
    testEnvironment: 'node',
    coverageDirectory: 'coverage',
    collectCoverageFrom: [
        'src/controllers/**/*.js',
        'src/routes/**/*.js',
        'src/middleware/**/*.js',
        'src/utils/**/*.js',
        'src/config/**/*.js',
        '!**/node_modules/**',
    ],
    testMatch: ['**/tests/**/*.test.js'],
    verbose: true,
    testTimeout: 10000,
};
