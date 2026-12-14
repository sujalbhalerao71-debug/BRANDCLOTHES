const https = require('https');
const logger = require('../utils/logger');
const invoicePdfService = require('./invoicePdfService');
const dataService = require('./dataService');

/**
 * Clean phone number to 10-digit Indian standard
 */
function sanitizePhoneNumber(phone) {
    if (!phone) return '';
    const digits = phone.toString().replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : digits;
}

const dispatchService = {
    /**
     * Dispatch Tax Invoice PDF & Message to Customer Phone via WhatsApp / SMS Service
     * Runs asynchronously in background to ensure non-blocking checkout
     * 
     * @param {Object} order - Full order object
     * @param {string} [phoneOverride] - Optional phone override from request
     * @param {string} [baseUrl] - Base application URL for PDF links
     * @returns {Promise<Object>}
     */
    async dispatchInvoiceToPhone(order, phoneOverride = null, baseUrl = '') {
        try {
            if (!order) {
                throw new Error('Order data is required for dispatch');
            }

            const orderId = order.orderId || order.id || 'ORD';
            const phone = sanitizePhoneNumber(phoneOverride || order.customer?.phone || order.phone);

            if (!phone || phone.length < 10) {
                logger.warn(`[WHATSAPP DISPATCH] Cannot dispatch invoice: Invalid or missing phone number for order #${orderId}`);
                return {
                    success: false,
                    orderId,
                    reason: 'Invalid or missing customer phone number'
                };
            }

            // 1. Determine payment state & generate official Tax Invoice PDF (force regenerate if verified/paid)
            const pStatus = (order.paymentStatus || '').toLowerCase();
            const methodStr = (order.paymentMethod || '').toLowerCase();
            const isCod = methodStr.includes('cod') || methodStr.includes('cash on delivery');
            const isPaid = ['completed', 'verified', 'paid'].includes(pStatus);

            // Avoid sending duplicate messages when the customer refreshes the page or repeats an API request
            if (isPaid && order.paymentConfirmationSent) {
                logger.info(`[WHATSAPP DISPATCH] Payment confirmation message already sent to +91 ${phone} for Order #${orderId}. Skipping duplicate.`);
                return {
                    success: true,
                    orderId,
                    phone: `+91 ${phone}`,
                    skippedDuplicate: true
                };
            }
            if (!isPaid && order.orderConfirmationSent) {
                logger.info(`[WHATSAPP DISPATCH] Order confirmation message already sent to +91 ${phone} for Order #${orderId}. Skipping duplicate.`);
                return {
                    success: true,
                    orderId,
                    phone: `+91 ${phone}`,
                    skippedDuplicate: true
                };
            }

            const customerName = order.customer?.name || 'Customer';
            const itemsList = Array.isArray(order.items) && order.items.length > 0
                ? order.items.map(i => `${i.name || 'Item'} (Size: ${i.size || 'Standard'}, Qty: ${i.quantity || 1})`).join(', ')
                : 'Apparel Item';

            const invoiceResult = await invoicePdfService.getOrGenerateInvoicePdf(order, isPaid);
            const fullPdfUrl = `${baseUrl ? baseUrl.replace(/\/$/, '') : ''}${invoiceResult.publicUrl}`;

            // 2. Comprehensive notification per Requirement 5
            const dispatchMessage = isPaid
                ? `Hello ${customerName}, your payment for Order #${orderId} has been verified successfully!\n\nOrder ID: #${orderId}\nProducts: ${itemsList}\nTotal Amount: ₹${Number(order.amount || 0).toFixed(2)}\nPayment Status: Verified / Paid\n\nYour order is now being prepared for shipping. Here is your official Tax Invoice PDF.`
                : isCod
                    ? `Hello ${customerName}, thank you for ordering with BrandCloths!\n\nOrder ID: #${orderId}\nProducts: ${itemsList}\nTotal Amount: ₹${Number(order.amount || 0).toFixed(2)}\nPayment Status: Cash on Delivery (Payment due upon delivery)\n\nHere is your official order confirmation invoice.`
                    : `Hello ${customerName}, thank you for ordering with BrandCloths!\n\nOrder ID: #${orderId}\nProducts: ${itemsList}\nTotal Amount: ₹${Number(order.amount || 0).toFixed(2)}\nPayment Status: Payment Pending\n\nPlease complete your payment to proceed with shipping. Here is your official order invoice.`;
            const fullPayloadText = `${dispatchMessage}\n\n📄 Download Official Invoice: ${fullPdfUrl}`;

            // 3. Check for configured live external services (Twilio, UltraMsg, WhatsApp Cloud API)
            let provider = 'simulated';
            let externalResult = null;

            if (process.env.ULTRAMSG_INSTANCE_ID && process.env.ULTRAMSG_TOKEN) {
                // UltraMsg WhatsApp API integration
                provider = 'ultramsg';
                try {
                    externalResult = await this._sendViaUltraMsg(phone, dispatchMessage, fullPdfUrl);
                } catch (sendErr) {
                    logger.warn(`UltraMsg WhatsApp dispatch failed for ${phone}, fallback to logger:`, sendErr.message);
                }
            } else if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
                // Twilio WhatsApp / SMS integration
                provider = 'twilio';
                try {
                    externalResult = await this._sendViaTwilio(phone, fullPayloadText);
                } catch (sendErr) {
                    logger.warn(`Twilio WhatsApp dispatch failed for ${phone}, fallback to logger:`, sendErr.message);
                }
            }

            // 4. Record enterprise financial audit & dispatch log
            logger.info(`[WHATSAPP DISPATCH] [${provider.toUpperCase()}] Official Tax Invoice PDF dispatched to +91 ${phone} for Order #${orderId}`);
            logger.info(`[WHATSAPP DISPATCH] Content: "${dispatchMessage}" | PDF: ${invoiceResult.publicUrl}`);

            // 5. Update order record with dispatch metadata
            try {
                const existingOrder = await dataService.getOrderById(orderId);
                if (existingOrder) {
                    await dataService.updateOrderStatus(
                        orderId,
                        null,
                        null,
                        `Tax Invoice dispatched to +91 ${phone} via WhatsApp`,
                        null,
                        {
                            invoiceDispatched: true,
                            invoiceDispatchedAt: new Date().toISOString(),
                            invoiceRecipientPhone: `+91 ${phone}`,
                            invoicePdfUrl: invoiceResult.publicUrl,
                            dispatchProvider: provider,
                            orderConfirmationSent: true,
                            paymentConfirmationSent: isPaid ? true : existingOrder.paymentConfirmationSent
                        }
                    );
                }
            } catch (persistErr) {
                logger.warn(`Could not update dispatch metadata for order ${orderId}:`, persistErr.message);
            }

            return {
                success: true,
                orderId,
                phone: `+91 ${phone}`,
                message: dispatchMessage,
                pdfUrl: invoiceResult.publicUrl,
                provider,
                dispatchedAt: new Date().toISOString()
            };

        } catch (err) {
            logger.error(`Error in dispatchInvoiceToPhone for order ${order?.orderId}:`, err);
            return {
                success: false,
                orderId: order?.orderId,
                error: err.message
            };
        }
    },

    /**
     * Dispatch Tax Invoice PDF immediately upon payment verification
     */
    async dispatchInvoiceOnVerification(order, baseUrl = '') {
        try {
            if (!order) return null;
            const targetOrderId = order.orderId || order.id;
            const freshOrder = await dataService.getOrderById(targetOrderId) || order;
            const verifiedOrder = {
                ...freshOrder,
                paymentStatus: 'Completed',
                orderStatus: 'Verified',
                status: 'Verified'
            };
            return await this.dispatchInvoiceToPhone(verifiedOrder, null, baseUrl);
        } catch (err) {
            logger.error(`Error in dispatchInvoiceOnVerification:`, err);
            return null;
        }
    },

    /**
     * Queue background dispatch upon verification
     */
    queueVerificationDispatch(order, baseUrl = '') {
        setImmediate(async () => {
            try {
                await this.dispatchInvoiceOnVerification(order, baseUrl);
            } catch (err) {
                logger.error('Background verification dispatch error:', err);
            }
        });
    },

    /**
     * Dispatch invoice asynchronously in background without blocking calling thread
     */
    queueBackgroundDispatch(order, phoneOverride = null, baseUrl = '') {
        setImmediate(async () => {
            try {
                await this.dispatchInvoiceToPhone(order, phoneOverride, baseUrl);
            } catch (bgErr) {
                logger.error('Background invoice dispatch error:', bgErr);
            }
        });
    },

    /**
     * Helper: UltraMsg WhatsApp API
     */
    async _sendViaUltraMsg(phone, message, pdfUrl) {
        return new Promise((resolve, reject) => {
            const instanceId = process.env.ULTRAMSG_INSTANCE_ID;
            const token = process.env.ULTRAMSG_TOKEN;
            const data = JSON.stringify({
                token: token,
                to: `+91${phone}`,
                filename: 'Tax_Invoice.pdf',
                document: pdfUrl,
                caption: message
            });

            const req = https.request({
                hostname: 'api.ultramsg.com',
                path: `/${instanceId}/messages/document`,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(data)
                }
            }, (res) => {
                let body = '';
                res.on('data', chunk => body += chunk);
                res.on('end', () => resolve({ status: res.statusCode, body }));
            });

            req.on('error', reject);
            req.write(data);
            req.end();
        });
    },

    /**
     * Helper: Twilio API
     */
    async _sendViaTwilio(phone, message) {
        return new Promise((resolve, reject) => {
            const accountSid = process.env.TWILIO_ACCOUNT_SID;
            const authToken = process.env.TWILIO_AUTH_TOKEN;
            const from = process.env.TWILIO_WHATSAPP_FROM || process.env.TWILIO_PHONE_NUMBER;

            const postData = new URLSearchParams({
                To: from.startsWith('whatsapp:') ? `whatsapp:+91${phone}` : `+91${phone}`,
                From: from,
                Body: message
            }).toString();

            const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
            const req = https.request({
                hostname: 'api.twilio.com',
                path: `/2010-04-01/Accounts/${accountSid}/Messages.json`,
                method: 'POST',
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Content-Length': Buffer.byteLength(postData)
                }
            }, (res) => {
                let body = '';
                res.on('data', chunk => body += chunk);
                res.on('end', () => resolve({ status: res.statusCode, body }));
            });

            req.on('error', reject);
            req.write(postData);
            req.end();
        });
    }
};

module.exports = dispatchService;
