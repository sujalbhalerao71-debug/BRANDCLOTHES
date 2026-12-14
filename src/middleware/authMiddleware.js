const jwt = require('jsonwebtoken');
const { errorResponse } = require('../utils/apiResponse');

const JWT_SECRET = process.env.JWT_SECRET || 'brand_clothes_jwt_secret_secure_key_2026_prod';

/**
 * Middleware to verify Admin JWT Token
 */
const requireAdminAuth = (req, res, next) => {
    let token = null;

    // Check Authorization Header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.split(' ')[1];
    } 
    // Fallback to cookie
    else if (req.cookies && req.cookies.admin_token) {
        token = req.cookies.admin_token;
    }
    // Fallback to query parameter (for SSE streams)
    else if (req.query && req.query.token) {
        token = req.query.token;
    }

    if (!token) {
        return errorResponse(res, 'Authentication required. Access denied.', 401);
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.admin = decoded;
        next();
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return errorResponse(res, 'Session expired. Please log in again.', 401);
        }
        return errorResponse(res, 'Invalid authentication token.', 401);
    }
};

/**
 * Middleware to verify Customer User JWT Token
 */
const requireUserAuth = (req, res, next) => {
    let token = null;

    // Check Authorization Header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.split(' ')[1];
    } 
    // Fallback to headers
    else if (req.headers['x-auth-token']) {
        token = req.headers['x-auth-token'];
    }
    // Fallback to cookie
    else if (req.cookies && (req.cookies.user_token || req.cookies.token || req.cookies.admin_token)) {
        token = req.cookies.user_token || req.cookies.token || req.cookies.admin_token;
    }

    if (!token) {
        return errorResponse(res, 'Authentication required. Please sign in to view your account.', 401);
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return errorResponse(res, 'Session expired. Please sign in again.', 401);
        }
        return errorResponse(res, 'Invalid authentication token.', 401);
    }
};

module.exports = {
    requireAdminAuth,
    requireUserAuth,
    authMiddleware: requireUserAuth,
    JWT_SECRET
};
