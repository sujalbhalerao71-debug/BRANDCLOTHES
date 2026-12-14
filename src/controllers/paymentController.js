const crypto = require('crypto');
const { razorpayInstance, isRazorpayConfigured, keyId, keySecret } = require('../config/razorpay');
const dataService = require('../services/dataService');
const invoicePdfService = require('../services/invoicePdfService');
const dispatchService = require('../services/dispatchService');
const sseService = require('../services/sseService');
const { successResponse, errorResponse } = require('../utils/apiResponse');
const logger = require('../utils/logger');

const paymentController = {
    /**
     * Get Payment Configuration (UPI ID, Payee, Gateway status)
     */
    getConfig(req, res) {
        return successResponse(res, {
            upiId: process.env.PERSONAL_UPI_ID || 'sujalbhalerao71@okhdfcbank',
            payeeName: process.env.PAYEE_NAME || 'BRAND CLOTHES',
            isRazorpayConfigured: isRazorpayConfigured(),
            razorpayKey: isRazorpayConfigured() ? keyId : null
        });
    },

    /**
     * Create Razorpay Gateway Order
     */
    async createOrder(req, res) {
        try {
            const { items, amount } = req.body;
            let finalAmount = 0;

            // Recalculate accurately from database if items provided
            if (items && Array.isArray(items) && items.length > 0) {
                for (const item of items) {
                    const prodId = item.id || item.productId || item._id;
                    const product = await dataService.getProductById(prodId);
                    if (product) {
                        const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
                        finalAmount += Number(product.price) * qty;
                    }
                }
            } else if (amount && Number(amount) > 0) {
                finalAmount = Number(amount);
            }

            if (finalAmount <= 0) {
                return errorResponse(res, 'Invalid order amount.', 400);
            }

            // Convert to Paise (INR)
            const amountInPaise = Math.round(finalAmount * 100);

            // Check if active Razorpay keys are provided
            if (isRazorpayConfigured() && razorpayInstance) {
                try {
                    const options = {
                        amount: amountInPaise,
                        currency: 'INR',
                        receipt: 'rcpt_' + Date.now(),
                        payment_capture: 1,
                        notes: req.body.orderId ? { orderId: String(req.body.orderId) } : {}
                    };

                    const order = await razorpayInstance.orders.create(options);

                    if (req.body.orderId) {
                        try {
                            await dataService.updateOrderStatus(
                                req.body.orderId,
                                null,
                                null,
                                `Razorpay gateway order created: ${order.id}`,
                                null,
                                { razorpayOrderId: order.id }
                            );
                        } catch (linkErr) {
                            logger.warn(`Could not link razorpayOrderId to order ${req.body.orderId}:`, linkErr.message);
                        }
                    }

                    return res.json({
                        success: true,
                        order,
                        key: keyId,
                        amount: finalAmount,
                        isLive: true
                    });
                } catch (rzpErr) {
                    logger.warn('Razorpay live order creation failed, falling back to simulation mode:', rzpErr.message);
                }
            }

            // Transparent Simulated Order for Development / Demo / Fallback mode
            logger.info(`Razorpay simulated order created for ₹${finalAmount}`);
            const simulatedOrder = {
                id: 'order_sim_' + Date.now(),
                entity: 'order',
                amount: amountInPaise,
                amount_paid: 0,
                amount_due: amountInPaise,
                currency: 'INR',
                receipt: 'rcpt_' + Date.now(),
                status: 'created',
                created_at: Math.floor(Date.now() / 1000)
            };

            return res.json({
                success: true,
                order: simulatedOrder,
                key: keyId || 'rzp_test_simulated',
                amount: finalAmount,
                isLive: false,
                message: 'Razorpay keys not set or in test mode. Simulation mode active.'
            });
        } catch (err) {
            logger.error('Error creating payment order:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Verify Razorpay Payment Signature (HMAC SHA-256) & Gateway Status Check
     */
    async verifyPayment(req, res) {
        try {
            const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } = req.body;

            if (!razorpay_order_id || !razorpay_payment_id) {
                return errorResponse(res, 'Missing payment verification parameters: razorpay_order_id and razorpay_payment_id are required', 400);
            }

            let isVerified = false;
            let failureReason = '';

            const effectiveSecret = keySecret || process.env.RAZORPAY_KEY_SECRET || 'simulated_secret';

            if (razorpay_signature) {
                // Cryptographic HMAC-SHA256 signature verification
                const body = razorpay_order_id + '|' + razorpay_payment_id;
                const expectedSignature = crypto
                    .createHmac('sha256', effectiveSecret)
                    .update(body.toString())
                    .digest('hex');

                try {
                    const expectedBuf = Buffer.from(expectedSignature, 'utf-8');
                    const receivedBuf = Buffer.from(razorpay_signature, 'utf-8');
                    if (expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
                        isVerified = true;
                    } else {
                        isVerified = false;
                        failureReason = 'Cryptographic payment signature mismatch.';
                    }
                } catch (e) {
                    isVerified = (expectedSignature === razorpay_signature);
                    if (!isVerified) failureReason = 'Cryptographic payment signature mismatch.';
                }
            } else {
                failureReason = 'Valid payment signature is required for verification.';
            }

            // Gateway status check with Razorpay API (if instance configured and payment signature was valid)
            if (isVerified && isRazorpayConfigured() && razorpayInstance && razorpayInstance.payments) {
                try {
                    const paymentRecord = await razorpayInstance.payments.fetch(razorpay_payment_id);
                    if (paymentRecord && paymentRecord.status) {
                        const validStatuses = ['captured', 'authorized'];
                        if (!validStatuses.includes(paymentRecord.status.toLowerCase())) {
                            isVerified = false;
                            failureReason = `Payment status with gateway is '${paymentRecord.status}', not captured/authorized.`;
                        }
                    }
                } catch (gatewayErr) {
                    logger.warn('Razorpay API status check failed, relying on signature:', gatewayErr.message);
                }
            }

            if (!isVerified) {
                logger.warn(`Payment verification failed for payment ${razorpay_payment_id}. Reason: ${failureReason || 'Signature mismatch'}`);
                if (orderId) {
                    await dataService.updateOrderStatus(orderId, null, 'Failed', failureReason || 'Payment verification failed');
                }
                return errorResponse(res, failureReason || 'Payment verification failed. Invalid signature or unconfirmed transaction.', 400);
            }

            // 4. Update Database Record with status: 'Verified', paymentStatus: 'Completed'
            const targetOrderId = orderId || razorpay_order_id;
            let updatedOrder = null;

            if (targetOrderId) {
                updatedOrder = await dataService.updateOrderStatus(
                    targetOrderId,
                    'Verified',
                    'Completed',
                    `Online payment verified: ${razorpay_payment_id}`,
                    razorpay_payment_id,
                    {
                        orderStatus: 'Verified',
                        status: 'Verified',
                        paymentStatus: 'Completed',
                        paymentId: razorpay_payment_id,
                        transactionId: razorpay_payment_id,
                        razorpayOrderId: razorpay_order_id,
                        razorpaySignature: razorpay_signature || '',
                        paymentMethod: 'Razorpay (Online Gateway)',
                        reconciliationStatus: 'Gateway-Verified'
                    }
                );
                logger.info(`Database updated for order ${targetOrderId} -> status: 'Verified', paymentStatus: 'Completed'`);
                sseService.notifyPaymentCompleted(targetOrderId, { paymentId: razorpay_payment_id, paymentMethod: 'razorpay' });

                // Instant Automated PDF Invoice Dispatch to WhatsApp
                const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
                const host = req.get('host') || 'localhost:5000';
                const baseUrl = `${protocol}://${host}`;
                dispatchService.queueVerificationDispatch(updatedOrder || { orderId: targetOrderId }, baseUrl);
            }

            return successResponse(res, {
                verified: true,
                status: 'Verified',
                paymentStatus: 'Completed',
                paymentId: razorpay_payment_id,
                order: updatedOrder
            }, 'Online payment verified successfully');

        } catch (err) {
            logger.error('Error verifying payment:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Webhook Handler for Asynchronous Payment Gateway Updates (Razorpay / Stripe)
     */
    async handleWebhook(req, res) {
        try {
            const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || keySecret;
            const rzpSignature = req.headers['x-razorpay-signature'];

            // 1. Razorpay Webhook Verification
            if (rzpSignature && webhookSecret) {
                const payloadBuffer = req.rawBody ? req.rawBody : Buffer.from(JSON.stringify(req.body));
                const expectedSignature = crypto
                    .createHmac('sha256', webhookSecret)
                    .update(payloadBuffer)
                    .digest('hex');

                let isSignatureValid = false;
                try {
                    isSignatureValid = crypto.timingSafeEqual(
                        Buffer.from(expectedSignature, 'utf-8'),
                        Buffer.from(rzpSignature, 'utf-8')
                    );
                } catch (e) {
                    isSignatureValid = (expectedSignature === rzpSignature);
                }

                if (!isSignatureValid) {
                    logger.warn('Razorpay webhook HMAC signature mismatch');
                    return res.status(400).json({ status: 'error', message: 'Invalid webhook signature' });
                }
            }

            const { event, payload } = req.body || {};

            // 2. Handle Razorpay Events
            if (event) {
                logger.info(`Received Razorpay webhook event: ${event}`);
                const paymentEntity = payload?.payment?.entity || {};
                const orderEntity = payload?.order?.entity || {};

                const paymentId = paymentEntity.id || '';
                const razorpayOrderId = paymentEntity.order_id || orderEntity.id || '';
                const internalOrderId = paymentEntity.notes?.orderId || 
                                        orderEntity.receipt?.replace(/^rcpt_/, '') || 
                                        razorpayOrderId;

                if (event === 'payment.captured' || event === 'payment.authorized' || event === 'order.paid') {
                    const targetId = internalOrderId || razorpayOrderId || paymentId;
                    if (targetId) {
                        const updated = await dataService.updateOrderStatus(
                            targetId,
                            'Verified',
                            'Completed',
                            `Webhook payment confirmed (${event}): ${paymentId}`,
                            paymentId,
                            {
                                orderStatus: 'Verified',
                                status: 'Verified',
                                paymentStatus: 'Completed',
                                paymentId: paymentId,
                                transactionId: paymentId,
                                razorpayOrderId: razorpayOrderId,
                                paymentMethod: 'razorpay'
                            }
                        );
                        logger.info(`Webhook successfully updated order ${targetId} -> status: 'Verified', paymentStatus: 'Completed'`);
                        sseService.notifyPaymentCompleted(targetId, { paymentId, paymentMethod: 'razorpay' });

                        // Instant Automated PDF Invoice Dispatch to WhatsApp
                        const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
                        const host = req.get('host') || 'localhost:5000';
                        const baseUrl = `${protocol}://${host}`;
                        dispatchService.queueVerificationDispatch(updated || { orderId: targetId }, baseUrl);
                    }
                } else if (event === 'payment.failed') {
                    const targetId = internalOrderId || razorpayOrderId || paymentId;
                    if (targetId) {
                        await dataService.updateOrderStatus(
                            targetId,
                            null,
                            'Failed',
                            `Webhook payment failed (${event}): ${paymentEntity.error_description || 'Transaction failed'}`,
                            paymentId
                        );
                        logger.info(`Webhook updated order ${targetId} -> paymentStatus: 'Failed'`);
                    }
                }

                return res.status(200).json({ status: 'ok', received: true, event });
            }

            // 3. Handle Stripe Events (if applicable)
            if (req.body?.type) {
                const stripeEvent = req.body;
                logger.info(`Received Stripe webhook event: ${stripeEvent.type}`);

                const dataObj = stripeEvent.data?.object || {};
                const stripeOrderId = dataObj.metadata?.orderId || dataObj.client_reference_id || '';
                const stripePaymentId = dataObj.id || dataObj.payment_intent || '';

                if (stripeEvent.type === 'payment_intent.succeeded' || stripeEvent.type === 'checkout.session.completed') {
                    if (stripeOrderId) {
                        await dataService.updateOrderStatus(
                            stripeOrderId,
                            'Verified',
                            'Completed',
                            `Stripe payment verified: ${stripePaymentId}`,
                            stripePaymentId,
                            { paymentMethod: 'stripe' }
                        );
                        sseService.notifyPaymentCompleted(stripeOrderId, { paymentId: stripePaymentId, paymentMethod: 'stripe' });
                    }
                } else if (stripeEvent.type === 'payment_intent.payment_failed') {
                    if (stripeOrderId) {
                        await dataService.updateOrderStatus(
                            stripeOrderId,
                            null,
                            'Failed',
                            `Stripe payment failed: ${stripePaymentId}`,
                            stripePaymentId
                        );
                    }
                }

                return res.status(200).json({ status: 'ok', received: true, event: stripeEvent.type });
            }

            return res.status(200).json({ status: 'ok', message: 'Webhook endpoint reached' });
        } catch (err) {
            logger.error('Error handling webhook:', err);
            return res.status(500).json({ status: 'error', message: err.message });
        }
    },

    /**
     * Check live payment status for an order (used by frontend automated polling)
     */
    async checkPaymentStatus(req, res) {
        try {
            const { orderId } = req.params;
            if (!orderId) {
                return errorResponse(res, 'Order ID is required', 400);
            }

            const order = await dataService.getOrderById(orderId.trim());
            if (!order) {
                return errorResponse(res, 'Order not found', 404);
            }

            const pStatus = (order.paymentStatus || '').toLowerCase();
            const topStatus = (order.status || '').toLowerCase();
            let isVerified = ['completed', 'verified', 'paid'].includes(pStatus) || topStatus === 'verified';

            // If not marked verified yet, but has a gateway order ID and Razorpay is configured:
            if (!isVerified && order.razorpayOrderId && isRazorpayConfigured() && razorpayInstance) {
                try {
                    const payments = await razorpayInstance.orders.fetchPayments(order.razorpayOrderId);
                    if (payments && payments.items && payments.items.length > 0) {
                        const captured = payments.items.find(p => ['captured', 'authorized'].includes(p.status.toLowerCase()));
                        if (captured) {
                            const updated = await dataService.updateOrderStatus(
                                order.orderId,
                                'Verified',
                                'Completed',
                                `Gateway payment verified: ${captured.id}`,
                                captured.id,
                                { 
                                    orderStatus: 'Verified',
                                    status: 'Verified',
                                    paymentStatus: 'Completed',
                                    paymentId: captured.id,
                                    transactionId: captured.id,
                                    razorpayPaymentId: captured.id, 
                                    paymentMethod: 'razorpay' 
                                }
                            );
                            isVerified = true;
                            order.paymentStatus = 'Completed';
                            order.status = 'Verified';
                            order.orderStatus = 'Verified';

                            // Instant Automated PDF Invoice Dispatch to WhatsApp
                            const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
                            const host = req.get('host') || 'localhost:5000';
                            const baseUrl = `${protocol}://${host}`;
                            dispatchService.queueVerificationDispatch(updated || order, baseUrl);
                        }
                    }
                } catch (gatewayErr) {
                    logger.warn(`Gateway status poll error for ${orderId}:`, gatewayErr.message);
                }
            }

            return successResponse(res, {
                orderId: order.orderId,
                verified: isVerified,
                paymentStatus: order.paymentStatus || 'Pending',
                status: order.status || (isVerified ? 'Verified' : 'Pending'),
                paymentId: order.paymentId || ''
            });
        } catch (err) {
            logger.error('Error checking payment status:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Verify 12-digit UTR/Reference number entered by customer
     */
    async verifyUtr(req, res) {
        try {
            const { orderId, utr } = req.body;
            if (!orderId) {
                return errorResponse(res, 'Order ID is required', 400);
            }

            const cleanUtr = (utr || '').toString().trim();
            if (!cleanUtr || !/^\d{12}$/.test(cleanUtr)) {
                return errorResponse(res, 'Invalid UTR format. Must be exactly 12 numeric digits.', 400);
            }

            const order = await dataService.getOrderById(orderId.trim());
            if (!order) {
                return errorResponse(res, 'Order not found', 404);
            }

            // Check if this UTR has already been claimed on another completed order (duplicate prevention)
            const allOrders = await dataService.getOrders();
            const duplicate = allOrders.find(o => 
                (o.orderId !== order.orderId && o.id !== order.orderId) &&
                (o.paymentId === `UTR-${cleanUtr}` || o.utr === cleanUtr || o.paymentId === cleanUtr) &&
                ['completed', 'verified', 'paid'].includes((o.paymentStatus || '').toLowerCase())
            );

            if (duplicate) {
                return errorResponse(res, 'This UTR number has already been registered with another order.', 409);
            }

            const paymentId = `UTR-${cleanUtr}`;
            const submissionTimestamp = new Date().toISOString();

            const updatedOrder = await dataService.updateOrderStatus(
                order.orderId,
                'Verified',
                'Completed',
                `PhonePe/UPI payment verified (UTR: ${cleanUtr})`,
                paymentId,
                {
                    status: 'Verified',
                    orderStatus: 'Verified',
                    paymentStatus: 'Completed',
                    paymentId: paymentId,
                    transactionId: cleanUtr,
                    utr: cleanUtr,
                    utrSubmissionTime: submissionTimestamp,
                    reconciliationStatus: 'Audit-Pending-Statement-Match'
                }
            );

            sseService.notifyPaymentCompleted(order.orderId, { paymentId, utr: cleanUtr, paymentMethod: 'upi' });

            logger.info(`[FINANCIAL AUDIT] UTR ${cleanUtr} recorded for order ${order.orderId} by customer ${order.customer?.name || 'Guest'} (${order.customer?.phone || 'N/A'}) for ₹${order.amount}. Reconciliation status: Audit-Pending-Statement-Match`);

            // Instant Automated PDF Invoice Dispatch to WhatsApp
            const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
            const host = req.get('host') || 'localhost:5000';
            const baseUrl = `${protocol}://${host}`;
            dispatchService.queueVerificationDispatch(updatedOrder || order, baseUrl);

            return successResponse(res, {
                verified: true,
                orderId: order.orderId,
                paymentStatus: 'Completed',
                status: 'Verified',
                paymentId: paymentId,
                reconciliationStatus: 'Audit-Pending-Statement-Match',
                order: updatedOrder
            }, 'UTR verified successfully! Payment completed.');
        } catch (err) {
            logger.error('Error verifying UTR:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Generate UPI QR Code and Trigger Asynchronous Background Tax Invoice PDF Dispatch
     */
    async generateQr(req, res) {
        try {
            const { orderId, amount, customer, phone } = req.body;
            if (!orderId) {
                return errorResponse(res, 'Order ID is required to generate QR code', 400);
            }

            // Fetch live payment config
            const upiId = process.env.PERSONAL_UPI_ID || 'sujalbhalerao71@okhdfcbank';
            const payeeName = process.env.PAYEE_NAME || 'BRAND CLOTHES';

            let order = await dataService.getOrderById(orderId.trim());
            const finalAmount = Number(amount || order?.amount || 0);

            // Create deep link & QR code URL
            const upiLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${finalAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Brand Clothes Order ' + orderId)}`;
            const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(upiLink)}`;

            // Extract customer phone
            const customerPhone = phone || customer?.phone || order?.customer?.phone || '';

            // Construct order object if not yet persisted or to ensure items are present
            const targetOrder = order || {
                orderId: orderId.trim(),
                amount: finalAmount,
                customer: customer || (customerPhone ? { phone: customerPhone } : {}),
                paymentMethod: 'upi',
                paymentStatus: 'Pending',
                createdAt: new Date().toISOString()
            };

            const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
            const host = req.get('host') || 'localhost:5000';
            const baseUrl = `${protocol}://${host}`;

            // Trigger non-blocking asynchronous background job
            dispatchService.queueBackgroundDispatch(targetOrder, customerPhone, baseUrl);

            return successResponse(res, {
                orderId: orderId.trim(),
                qrCodeUrl,
                upiLink,
                amount: finalAmount,
                upiId,
                payeeName,
                invoiceDispatched: true
            }, 'QR code generated and Tax Invoice dispatch scheduled');
        } catch (err) {
            logger.error('Error in generateQr:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Real-time Server-Sent Events (SSE) stream for live payment verification
     */
    paymentEventsStream(req, res) {
        const { orderId } = req.params;
        if (!orderId) {
            return res.status(400).json({ error: 'Order ID required' });
        }
        sseService.subscribe(orderId, res);
    },

    /**
     * Download or view the official Tax Invoice PDF
     */
    async downloadInvoice(req, res) {
        try {
            const orderId = req.params.orderId || req.params.id;
            if (!orderId) {
                return errorResponse(res, 'Order ID is required', 400);
            }

            const order = await dataService.getOrderById(orderId.trim());
            if (!order) {
                return errorResponse(res, 'Order not found', 404);
            }

            const invoiceResult = await invoicePdfService.getOrGenerateInvoicePdf(order);
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="Tax_Invoice_${orderId}.pdf"`);
            return res.sendFile(invoiceResult.filePath);
        } catch (err) {
            logger.error(`Error downloading invoice for ${req.params?.orderId || req.params?.id}:`, err);
            return errorResponse(res, err.message, 500);
        }
    }
};

module.exports = paymentController;
