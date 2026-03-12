// Global error handler middleware
const errorHandler = (err, req, res, next) => {
    console.error('Error:', err);

    // Database errors
    if (err.code === '23505') { // Unique violation
        return res.status(400).json({ error: 'Duplicate entry. Record already exists.' });
    }

    if (err.code === '23503') { // Foreign key violation
        return res.status(400).json({ error: 'Invalid reference. Related record not found.' });
    }

    if (err.code === '23502') { // Not null violation
        return res.status(400).json({ error: 'Required field missing.' });
    }

    // Validation errors
    if (err.name === 'ValidationError') {
        return res.status(400).json({ error: err.message });
    }

    // Default error
    res.status(err.status || 500).json({
        error: err.message || 'Internal server error',
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
};

module.exports = errorHandler;
