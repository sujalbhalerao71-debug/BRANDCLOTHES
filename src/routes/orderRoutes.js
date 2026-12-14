const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const returnController = require('../controllers/returnController');
const paymentController = require('../controllers/paymentController');
const { requireAdminAuth } = require('../middleware/authMiddleware');
const { orderLimiter } = require('../middleware/rateLimiter');

// Public Customer Routes
router.post('/', orderLimiter, orderController.createOrder);
router.post('/confirm-payment', orderController.confirmPayment);
router.get('/track/:id', orderController.trackOrder);
router.post('/return-request', orderLimiter, returnController.createReturnRequest);
router.get('/return-eligibility/:id', returnController.checkReturnEligibility);
router.get('/:id/invoice', paymentController.downloadInvoice);

// Admin Protected Routes
router.get('/', requireAdminAuth, orderController.getAllOrders);
router.post('/status', requireAdminAuth, orderController.updateOrderStatus);

module.exports = router;
