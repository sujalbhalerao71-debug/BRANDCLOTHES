const rateLimit = require('express-rate-limit');
const { errorResponse } = require('../utils/apiResponse');

// General API Rate Limiter
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 300, // 300 requests per IP per window
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        errorResponse(res, 'Too many requests. Please try again later.', 429);
    }
});

// Stricter Rate Limiter for Login Attempts (Brute Force Protection)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 15, // 15 failed/login requests per 15 minutes
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        errorResponse(res, 'Too many login attempts. Please try again after 15 minutes.', 429);
    }
});

// Order Creation Rate Limiter
const orderLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        errorResponse(res, 'Too many order requests. Please try again in a few minutes.', 429);
    }
});

module.exports = {
    apiLimiter,
    authLimiter,
    orderLimiter
};
