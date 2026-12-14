const express = require('express');
const router = express.Router();
const returnController = require('../controllers/returnController');
const { requireAdminAuth, requireUserAuth } = require('../middleware/authMiddleware');
const { orderLimiter, apiLimiter } = require('../middleware/rateLimiter');
const upload = require('../middleware/uploadMiddleware');

// Custom Multer wrapper so JSON requests without multipart headers still proceed seamlessly
const handleOptionalUpload = (req, res, next) => {
    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('multipart/form-data')) {
        upload.single('proofPhoto')(req, res, (err) => {
            if (err) {
                return res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
            }
            next();
        });
    } else {
        next();
    }
};

// =====================================
// CUSTOMER ROUTES
// =====================================

// Submit return request (Public or Customer, rate-limited)
router.post('/', orderLimiter, handleOptionalUpload, returnController.createReturnRequest);

// Check return eligibility for an order
router.get('/eligibility/:orderId', apiLimiter, returnController.checkReturnEligibility);

// Get authenticated customer's return requests
router.get('/my-returns', requireUserAuth, returnController.getMyReturns);

// Get single return request details
router.get('/:returnId', apiLimiter, returnController.getReturnDetails);

// =====================================
// ADMIN PROTECTED ROUTES
// =====================================

// Get all return requests with filters and search
router.get('/admin/all', requireAdminAuth, returnController.getAllReturns);

// Get return statistics
router.get('/admin/stats', requireAdminAuth, returnController.getReturnStats);

// Get single return details for admin
router.get('/admin/:returnId', requireAdminAuth, returnController.getReturnDetails);

// Approve return request
router.post('/admin/:returnId/approve', requireAdminAuth, returnController.approveReturn);

// Reject return request (reason required)
router.post('/admin/:returnId/reject', requireAdminAuth, returnController.rejectReturn);

// Update logistics status (Return Pickup Pending, Item Received, etc.)
router.post('/admin/:returnId/status', requireAdminAuth, returnController.updateStatus);

// Process real refund (Razorpay API or confirmed manual COD refund)
router.post('/admin/:returnId/refund', requireAdminAuth, returnController.processRefund);

// Retry WhatsApp notification
router.post('/admin/:returnId/notify', requireAdminAuth, returnController.retryNotification);

module.exports = router;

