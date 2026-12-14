const logger = require('../utils/logger');
const { errorResponse } = require('../utils/apiResponse');

/**
 * 404 Route Not Found Handler
 */
const notFoundHandler = (req, res, next) => {
    if (req.originalUrl.startsWith('/api/')) {
        return errorResponse(res, `API route not found: ${req.method} ${req.originalUrl}`, 404);
    }
    res.status(404).send('<!DOCTYPE html><html><head><title>404 Not Found</title></head><body style="font-family:sans-serif;text-align:center;padding:50px;"><h1>404</h1><p>Page Not Found</p><a href="/">Return Home</a></body></html>');
};

/**
 * Global Error Handler Middleware
 */
const globalErrorHandler = (err, req, res, next) => {
    logger.error(`Unhandled Error: ${err.message}`, {
        path: req.originalUrl,
        method: req.method,
        stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });

    // Handle Multer errors
    if (err.name === 'MulterError') {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return errorResponse(res, 'File size exceeds maximum limit of 15MB', 400);
        }
        return errorResponse(res, `Upload error: ${err.message}`, 400);
    }

    // Handle JSON syntax errors
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        return errorResponse(res, 'Malformed JSON payload', 400);
    }

    const statusCode = err.statusCode || 500;
    const message = process.env.NODE_ENV === 'production' && statusCode === 500
        ? 'Internal Server Error'
        : err.message || 'Internal Server Error';

    return errorResponse(res, message, statusCode, process.env.NODE_ENV === 'development' ? err.stack : undefined);
};

module.exports = {
    notFoundHandler,
    globalErrorHandler
};
