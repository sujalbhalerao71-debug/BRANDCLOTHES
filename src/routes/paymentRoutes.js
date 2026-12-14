const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');

// Get payment settings & UPI ID
router.get('/config', paymentController.getConfig);

// Create payment gateway order
router.post('/create-order', paymentController.createOrder);

// Verify payment signature
router.post('/verify', paymentController.verifyPayment);

// Webhook listener for asynchronous gateway payment events
router.post('/webhook', paymentController.handleWebhook);

// Check live payment status (used for automated polling)
router.get('/status/:orderId', paymentController.checkPaymentStatus);

// Verify 12-digit UTR/Reference number
router.post('/verify-utr', paymentController.verifyUtr);

// Generate QR Code and trigger Tax Invoice dispatch
router.post('/generate-qr', paymentController.generateQr);

// Real-time Server-Sent Events (SSE) stream for live payment completion
router.get('/events/:orderId', paymentController.paymentEventsStream);

// Official Tax Invoice PDF download/preview
router.get('/invoice/:orderId', paymentController.downloadInvoice);

module.exports = router;
