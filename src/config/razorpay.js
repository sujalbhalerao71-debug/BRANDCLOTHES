const Razorpay = require('razorpay');
const logger = require('../utils/logger');

const keyId = process.env.RAZORPAY_KEY_ID || '';
const keySecret = process.env.RAZORPAY_KEY_SECRET || '';

const isRazorpayConfigured = () => {
    return Boolean(keyId && keySecret && keyId !== 'rzp_test_yourKeyHere' && keyId !== 'rzp_test_dummyKey');
};

let razorpayInstance = null;

try {
    razorpayInstance = new Razorpay({
        key_id: keyId || 'rzp_test_placeholder',
        key_secret: keySecret || 'placeholder_secret'
    });
} catch (err) {
    logger.warn('Failed to initialize Razorpay SDK instance:', err.message);
}

module.exports = {
    razorpayInstance,
    isRazorpayConfigured,
    keyId,
    keySecret
};
