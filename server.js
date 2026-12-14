require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const path = require('path');

const { connectDB } = require('./src/config/db');
const logger = require('./src/utils/logger');
const { apiLimiter } = require('./src/middleware/rateLimiter');
const { notFoundHandler, globalErrorHandler } = require('./src/middleware/errorHandler');

// Route imports
const authRoutes = require('./src/routes/authRoutes');
const productRoutes = require('./src/routes/productRoutes');
const orderRoutes = require('./src/routes/orderRoutes');
const paymentRoutes = require('./src/routes/paymentRoutes');
const wishlistRoutes = require('./src/routes/wishlistRoutes');
const userRoutes = require('./src/routes/userRoutes');
const returnRoutes = require('./src/routes/returnRoutes');
const adminReturnRoutes = require('./src/routes/adminReturnRoutes');

// Controllers for legacy compatibility
const orderController = require('./src/controllers/orderController');
const paymentController = require('./src/controllers/paymentController');
const { requireAdminAuth } = require('./src/middleware/authMiddleware');

const app = express();
const PORT = process.env.PORT || 5000;

// Connect to Database (Resilient Mongoose / Local Fallback)
connectDB();

// 1. Security Headers via Helmet (with permissive CSP for Razorpay, Fonts, CDNs & Inline Attributes)
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: [
                "'self'", 
                "'unsafe-inline'", 
                "'unsafe-eval'", 
                "https://checkout.razorpay.com", 
                "https://cdnjs.cloudflare.com",
                "https://cdn.jsdelivr.net"
            ],
            scriptSrcAttr: ["'unsafe-inline'"],
            styleSrc: [
                "'self'", 
                "'unsafe-inline'", 
                "https://cdnjs.cloudflare.com", 
                "https://fonts.googleapis.com"
            ],
            fontSrc: [
                "'self'", 
                "data:",
                "https://cdnjs.cloudflare.com", 
                "https://fonts.gstatic.com"
            ],
            imgSrc: ["'self'", "data:", "blob:", "https://*"],
            mediaSrc: ["'self'", "data:", "blob:", "https://*"],
            frameSrc: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"],
            connectSrc: ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com"]
        }
    },
    crossOriginEmbedderPolicy: false
}));

// 2. CORS & Cookie Parser
app.use(cors({
    origin: true,
    credentials: true
}));
app.use(cookieParser());

// 3. Body Parsers (with rawBody capture for webhook HMAC signature verification)
app.use(express.json({ 
    limit: '10mb',
    verify: (req, res, buf) => {
        req.rawBody = buf;
    }
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 4. Request Logging
if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('short'));
}

// 5. Serve Static Files
app.use(express.static(path.join(__dirname, 'public'), {
    maxAge: process.env.NODE_ENV === 'production' ? '1d' : 0
}));

// 6. Rate Limiting on API endpoints
app.use('/api/', apiLimiter);

// 7. Core Modular API Routes
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/returns', returnRoutes);
app.use('/api/admin/returns', adminReturnRoutes);

// 8. Backwards-Compatible API Endpoints (ensures zero breaking changes for existing callers)
app.post('/api/create-order', paymentController.createOrder);
app.post('/api/save-order', orderController.createOrder);
app.post('/api/update-order-status', requireAdminAuth, orderController.updateOrderStatus);

// 9. Page View Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

app.get('/wishlist', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'wishlist.html'));
});

app.get('/profile', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'profile.html'));
});

// 10. Centralized Error Handlers
app.use(notFoundHandler);
app.use(globalErrorHandler);

// 11. Server Listener (Only listen when executed directly, not when required by tests)
if (require.main === module) {
    const server = app.listen(PORT, () => {
        logger.info(`⚡ BRAND CLOTHES Server running in ${process.env.NODE_ENV || 'development'} mode on http://localhost:${PORT}`);
        logger.info(`🛡️ Admin Portal: http://localhost:${PORT}/admin`);
    });

    // Graceful Shutdown
    process.on('SIGTERM', () => {
        logger.info('SIGTERM received. Shutting down gracefully...');
        server.close(() => {
            logger.info('Process terminated.');
        });
    });
}

module.exports = app;