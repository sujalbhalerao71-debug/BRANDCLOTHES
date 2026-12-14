const https = require('https');
const logger = require('../utils/logger');

/**
 * Normalize phone number to international E.164 without '+' for WhatsApp (e.g., 919876543210)
 */
function normalizePhoneNumber(phone) {
    if (!phone) return '';
    const digits = phone.toString().replace(/\D/g, '');
    if (digits.length === 10) {
        return `91${digits}`; // Default India country code
    }
    if (digits.length === 12 && digits.startsWith('91')) {
        return digits;
    }
    return digits;
}

const whatsappService = {
    /**
     * Send WhatsApp notification based on specified event
     * Non-blocking: returns log result without throwing errors that disrupt main business logic
     * 
     * @param {string} event - One of the 7 specified events
     * @param {Object} data - Contextual data (customer, returnRequest, order, refund)
     * @returns {Promise<Object>} Notification log entry
     */
    async sendNotification(event, data = {}) {
        const customerName = data.customerName || data.customer?.name || 'Customer';
        const rawPhone = data.customerPhone || data.customer?.phone || '';
        const phone = normalizePhoneNumber(rawPhone);
        const orderId = data.orderId || 'ORD';
        const returnId = data.returnId || data.returnRequestId || 'RET';
        const supportContact = process.env.SUPPORT_WHATSAPP || '919272433714';

        // Format product names summary
        let productName = 'Apparel Item';
        if (Array.isArray(data.items) && data.items.length > 0) {
            productName = data.items.map(i => `${i.name || 'Item'} (Size: ${i.size || 'M'}, Qty: ${i.quantity || 1})`).join(', ');
        } else if (data.productName) {
            productName = data.productName;
        }

        let messageText = '';

        switch (event) {
            case 'RETURN_REQUEST_SUBMITTED':
                messageText = 
`Hello ${customerName}, we have received your return request for Order #${orderId} at BrandCloths.

Return Request ID: ${returnId}
Product: ${productName}
Reason: ${data.reason || data.returnReason || 'Customer requested return'}
Current Status: PENDING (Pending Developer Approval)

Please note: Your request has been recorded and is currently pending developer approval. Only an authorized developer/admin can review and approve return requests.

Our team will review your request and notify you with the next steps once approved.

Track your request through your BrandCloths account.

Thank you for shopping with BrandCloths!`;
                break;

            case 'RETURN_APPROVED':
                messageText = 
`Hello ${customerName}, good news! Your return request for Order #${orderId} has been approved by developer.

Return Request ID: ${returnId}
Product: ${productName}
Current Status: APPROVED

Next Return Instructions:
${data.nextStep || '1. Please keep the apparel securely packed with all original BRAND CLOTHES tags, barcode stickers, and packaging intact.\n2. Our reverse logistics courier partner will schedule doorstep pickup at your delivery address within 24-48 business hours.\n3. Hand over the package to the pickup agent upon inspection.'}

Your refund will be processed according to our return policy after the required return inspection is completed.

We will notify you when your refund is initiated and when its status changes.

Thank you for shopping with BrandCloths!`;
                break;

            case 'RETURN_REJECTED':
                messageText = 
`Hello ${customerName}, we have reviewed your return request for Order #${orderId}.

Unfortunately, your return request has been rejected.

Return Request ID: ${returnId}
Current Status: REJECTED
Rejection Reason: ${data.rejectionReason || 'Does not meet return eligibility requirements.'}

If you have any questions or need further clarification, please contact BrandCloths Support at +${supportContact}.

Thank you for shopping with BrandCloths.`;
                break;

            case 'RETURN_PICKUP_OR_RECEIVED':
                messageText = 
`Hello ${customerName}, update on your return for Order #${orderId} (Return #${returnId}):

Status: ${data.status || 'Item Received at Warehouse'}
Details: ${data.details || 'Your returned package has been received and is undergoing quality verification.'}

Thank you,
BrandCloths Support`;
                break;

            case 'REFUND_INITIATED':
                messageText = 
`Hello ${customerName}, your refund for Order #${orderId} has been initiated.

Order ID: #${orderId}
Return Request ID: ${returnId}
Refund Amount: ₹${Number(data.refundAmount || 0).toFixed(2)}
Refund Status: INITIATED (Processing)
Refund Reference: ${data.refundReference || data.providerRefundId || 'REF-' + Date.now()}

The time required for the refund to reflect in your account depends on your payment provider and bank (typically 3-5 business days).

We will send you another notification as soon as the refund is fully completed.

Thank you,
BrandCloths Support`;
                break;

            case 'REFUND_COMPLETED':
                messageText = 
`Hello ${customerName}, your refund has been successfully COMPLETED!

Order ID: #${orderId}
Return Request ID: ${returnId}
Refund Amount: ₹${Number(data.refundAmount || 0).toFixed(2)}
Refund Status: COMPLETED
Refund Reference: ${data.refundReference || data.providerRefundId || 'REF-SUCCESS'}

The refund has been successfully credited to your original payment method or bank account.

Thank you for shopping with BrandCloths!`;
                break;

            case 'REFUND_FAILED':
                messageText = 
`Hello ${customerName}, an update regarding your refund for Order #${orderId} (Return #${returnId}):

Your refund requires manual processing by our billing desk. Please rest assured our support team is actively assisting and will update you shortly.

If you have questions, please reach out to us at +${supportContact}.

Thank you,
BrandCloths Support`;
                break;

            case 'ORDER_CREATED': {
                const isPaid = ['completed', 'verified', 'paid'].includes((data.paymentStatus || '').toLowerCase());
                messageText = 
`Hello ${customerName}, thank you for placing your order with BrandCloths!

Order ID: #${orderId}
Product Details: ${productName}
Total Amount: ₹${Number(data.amount || 0).toFixed(2)}
Payment Status: ${isPaid ? 'Completed / Verified' : 'Pending'}

${isPaid 
    ? 'Your payment has been verified and your order is confirmed! We are preparing your order for dispatch.' 
    : 'Please note: Your payment is currently pending. Please complete your payment to proceed with fulfillment and shipping.'}

Track your order anytime through your BrandCloths account or with your Order ID.

Thank you for shopping with BrandCloths!`;
                break;
            }

            case 'PAYMENT_CONFIRMED': {
                messageText = 
`Hello ${customerName}, your payment for Order #${orderId} has been successfully verified!

Order ID: #${orderId}
Amount Paid: ₹${Number(data.amount || 0).toFixed(2)}
Payment Method: ${data.paymentMethod || 'Online Payment'}
Payment Reference: ${data.paymentId || data.utr || 'VERIFIED'}
Payment Status: Verified / Completed

Your order is now confirmed and scheduled for dispatch.

Thank you for shopping with BrandCloths!`;
                break;
            }

            default:
                messageText = `Hello ${customerName}, notification regarding return #${returnId} on order #${orderId}. BrandCloths Support.`;
        }

        const notificationLog = {
            event,
            recipient: phone ? `+${phone}` : 'Unknown',
            provider: 'simulated',
            messageId: `MSG-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            status: 'pending',
            timestamp: new Date().toISOString(),
            error: '',
            messageText
        };

        if (!phone || phone.length < 10) {
            notificationLog.status = 'failed';
            notificationLog.error = 'Invalid recipient phone number';
            logger.warn(`[WHATSAPP NOTIFICATION] Skipped: ${notificationLog.error} for return ${returnId}`);
            return notificationLog;
        }

        // Check configured providers in priority order
        try {
            if (process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
                // Official WhatsApp Cloud API (Meta Graph API)
                notificationLog.provider = 'meta_cloud_api';
                const result = await this._sendMetaCloudMessage(phone, messageText);
                notificationLog.status = 'sent';
                notificationLog.messageId = result.messageId || notificationLog.messageId;
                logger.info(`[WHATSAPP NOTIFICATION] [META CLOUD] Dispatched to +${phone} for event ${event}`);
            } else if (process.env.ULTRAMSG_INSTANCE_ID && process.env.ULTRAMSG_TOKEN) {
                // UltraMsg WhatsApp Gateway
                notificationLog.provider = 'ultramsg';
                const result = await this._sendUltraMsg(phone, messageText);
                notificationLog.status = 'sent';
                notificationLog.messageId = result.id || notificationLog.messageId;
                logger.info(`[WHATSAPP NOTIFICATION] [ULTRAMSG] Dispatched to +${phone} for event ${event}`);
            } else if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
                // Twilio WhatsApp API
                notificationLog.provider = 'twilio';
                const result = await this._sendTwilio(phone, messageText);
                notificationLog.status = 'sent';
                notificationLog.messageId = result.sid || notificationLog.messageId;
                logger.info(`[WHATSAPP NOTIFICATION] [TWILIO] Dispatched to +${phone} for event ${event}`);
            } else {
                // Legitimate Simulated Provider with Audit Log
                notificationLog.provider = 'unconfigured_fallback';
                notificationLog.status = 'unconfigured_fallback';
                notificationLog.error = 'External WhatsApp provider not configured in .env (Requires WHATSAPP_TOKEN, ULTRAMSG_TOKEN, or TWILIO_AUTH_TOKEN)';
                logger.info(`[WHATSAPP AUDIT] [UNCONFIGURED FALLBACK] Message prepared for +${phone} (Event: ${event}):\n${messageText}`);
            }
        } catch (err) {
            notificationLog.status = 'failed';
            notificationLog.error = err.message || 'Provider dispatch failed';
            logger.error(`[WHATSAPP NOTIFICATION] Dispatch failed for ${phone} (${event}):`, err.message);
        }

        return notificationLog;
    },

    /**
     * Send via WhatsApp Business Platform / Meta Cloud API
     */
    async _sendMetaCloudMessage(phone, text) {
        return new Promise((resolve, reject) => {
            const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
            const token = process.env.WHATSAPP_TOKEN;

            const postData = JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: phone,
                type: 'text',
                text: { preview_url: false, body: text }
            });

            const req = https.request({
                hostname: 'graph.facebook.com',
                port: 443,
                path: `/v18.0/${phoneNumberId}/messages`,
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(postData)
                },
                timeout: 10000
            }, (res) => {
                let responseBody = '';
                res.on('data', chunk => { responseBody += chunk; });
                res.on('end', () => {
                    try {
                        const parsed = JSON.parse(responseBody);
                        if (res.statusCode >= 200 && res.statusCode < 300) {
                            resolve({ messageId: parsed.messages?.[0]?.id });
                        } else {
                            reject(new Error(parsed.error?.message || `Meta API error ${res.statusCode}`));
                        }
                    } catch (e) {
                        reject(new Error(`Failed to parse Meta API response: ${responseBody}`));
                    }
                });
            });

            req.on('error', reject);
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('Meta Cloud API connection timeout'));
            });

            req.write(postData);
            req.end();
        });
    },

    /**
     * Send via UltraMsg WhatsApp API
     */
    async _sendUltraMsg(phone, text) {
        return new Promise((resolve, reject) => {
            const instanceId = process.env.ULTRAMSG_INSTANCE_ID;
            const token = process.env.ULTRAMSG_TOKEN;

            const postData = JSON.stringify({
                token,
                to: `+${phone}`,
                body: text
            });

            const req = https.request({
                hostname: 'api.ultramsg.com',
                port: 443,
                path: `/${instanceId}/messages/chat`,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(postData)
                },
                timeout: 10000
            }, (res) => {
                let responseBody = '';
                res.on('data', chunk => { responseBody += chunk; });
                res.on('end', () => {
                    try {
                        const parsed = JSON.parse(responseBody);
                        if (parsed.sent === 'true' || parsed.sent === true || parsed.id) {
                            resolve(parsed);
                        } else {
                            reject(new Error(parsed.message || 'UltraMsg rejected request'));
                        }
                    } catch (e) {
                        reject(new Error('Failed to parse UltraMsg response'));
                    }
                });
            });

            req.on('error', reject);
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('UltraMsg API timeout'));
            });

            req.write(postData);
            req.end();
        });
    },

    /**
     * Send via Twilio WhatsApp API
     */
    async _sendTwilio(phone, text) {
        return new Promise((resolve, reject) => {
            const accountSid = process.env.TWILIO_ACCOUNT_SID;
            const authToken = process.env.TWILIO_AUTH_TOKEN;
            const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER || 'whatsapp:+14155238886';

            const querystring = require('querystring');
            const postData = querystring.stringify({
                From: fromNumber,
                To: `whatsapp:+${phone}`,
                Body: text
            });

            const authHeader = 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64');

            const req = https.request({
                hostname: 'api.twilio.com',
                port: 443,
                path: `/2010-04-01/Accounts/${accountSid}/Messages.json`,
                method: 'POST',
                headers: {
                    'Authorization': authHeader,
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Content-Length': Buffer.byteLength(postData)
                },
                timeout: 10000
            }, (res) => {
                let responseBody = '';
                res.on('data', chunk => { responseBody += chunk; });
                res.on('end', () => {
                    try {
                        const parsed = JSON.parse(responseBody);
                        if (res.statusCode >= 200 && res.statusCode < 300) {
                            resolve({ sid: parsed.sid });
                        } else {
                            reject(new Error(parsed.message || `Twilio error ${res.statusCode}`));
                        }
                    } catch (e) {
                        reject(new Error('Failed to parse Twilio response'));
                    }
                });
            });

            req.on('error', reject);
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('Twilio API timeout'));
            });

            req.write(postData);
            req.end();
        });
    }
};

module.exports = whatsappService;

