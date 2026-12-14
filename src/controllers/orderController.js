const dataService = require('../services/dataService');
const dispatchService = require('../services/dispatchService');
const sseService = require('../services/sseService');
const { successResponse, errorResponse } = require('../utils/apiResponse');
const logger = require('../utils/logger');

const orderController = {
    /**
     * Place a new order with SERVER-SIDE PRICE VALIDATION
     */
    async createOrder(req, res) {
        try {
            const { customer, items, paymentMethod = 'razorpay', paymentId = '', razorpayOrderId = '', razorpaySignature = '', paymentStatus = 'Verified' } = req.body;

            // 1. Validate Customer details
            if (!customer || !customer.name || !customer.phone || !customer.address || !customer.city || !customer.pincode) {
                return errorResponse(res, 'Please provide complete customer name, phone, address, city, and pincode.', 400);
            }

            // 2. Validate Items
            if (!items || !Array.isArray(items) || items.length === 0) {
                return errorResponse(res, 'Your shopping bag is empty.', 400);
            }

            // 3. Server-side price recalculation & item verification
            let calculatedTotal = 0;
            const validatedItems = [];

            for (const item of items) {
                const prodId = item.id || item.productId || item._id;
                const product = await dataService.getProductById(prodId);

                if (!product) {
                    return errorResponse(res, `Item not found or no longer available: ${item.name || prodId}`, 400);
                }

                const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
                const actualPrice = Number(product.price);
                const itemTotal = actualPrice * qty;
                calculatedTotal += itemTotal;

                validatedItems.push({
                    productId: product._id || product.id,
                    name: product.name,
                    price: actualPrice,
                    size: item.size || 'M',
                    quantity: qty
                });
            }

            // 4. Generate unique Order ID
            const orderId = 'ORD-' + Date.now();

            // Strict Server-Side Payment Status Initialization
            const cleanMethod = (paymentMethod || 'razorpay').toLowerCase();
            const isCod = cleanMethod === 'cod';
            const initialPaymentStatus = 'Pending';
            const initialOrderStatus = isCod ? 'Confirmed' : 'Pending';
            const finalPaymentId = isCod ? ('COD-' + Date.now()) : (paymentId || ('PAY-' + Date.now()));
            const methodLabel = isCod 
                ? 'Cash on Delivery (COD)' 
                : (cleanMethod === 'upi' ? 'UPI' : 'Razorpay (Online Payment)');

            const orderPayload = {
                orderId,
                customer: {
                    name: customer.name.trim(),
                    phone: customer.phone.trim(),
                    address: customer.address.trim(),
                    city: customer.city.trim(),
                    pincode: customer.pincode.trim()
                },
                items: validatedItems,
                amount: Math.round(calculatedTotal * 100) / 100, // True server verified price
                paymentMethod: methodLabel,
                paymentId: finalPaymentId,
                transactionId: finalPaymentId,
                paymentStatus: initialPaymentStatus,
                orderStatus: initialOrderStatus,
                status: initialOrderStatus,
                reconciliationStatus: isCod ? 'COD-Collection-Pending' : undefined,
                createdAt: new Date().toISOString()
            };

            const savedOrder = await dataService.createOrder(orderPayload);
            logger.info(`Order placed successfully: ${orderId} by ${customer.name} for ₹${orderPayload.amount} [Payment: ${initialPaymentStatus}, Method: ${methodLabel}]`);

            // Queue immediate WhatsApp order confirmation to customer's registered mobile number
            const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
            const host = req.get('host') || 'localhost:5000';
            const baseUrl = `${protocol}://${host}`;
            dispatchService.queueBackgroundDispatch(savedOrder, customer.phone, baseUrl);

            // Return backwards compatible { success: true, orderId: ... }
            return res.status(201).json({
                success: true,
                orderId: savedOrder.orderId,
                amount: savedOrder.amount,
                isCod: isCod,
                order: savedOrder
            });
        } catch (err) {
            logger.error('Failed to create order:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Get All Orders (Admin Only) - Fresh non-cached data
     */
    async getAllOrders(req, res) {
        try {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
            const orders = await dataService.getOrders();
            // Return array directly for frontend table compatibility
            return res.json(orders);
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Confirm Payment (Customer completes payment on UPI modal)
     */
    async confirmPayment(req, res) {
        try {
            const { orderId, utr } = req.body;
            if (!orderId) {
                return errorResponse(res, 'Order ID is required', 400);
            }

            const order = await dataService.getOrderById(orderId);
            if (!order) {
                return errorResponse(res, 'Order not found', 404);
            }

            const cleanUtr = (utr || '').trim();
            const isAlreadyPaid = ['completed', 'verified', 'paid'].includes((order.paymentStatus || '').toLowerCase()) || 
                                  ['verified'].includes((order.orderStatus || order.status || '').toLowerCase());

            if (!isAlreadyPaid) {
                if (!cleanUtr) {
                    return errorResponse(res, 'Payment has not been completed. Please complete payment or enter a verified 12-digit UTR.', 400);
                }
                if (!/^\d{12}$/.test(cleanUtr)) {
                    return errorResponse(res, 'Invalid UTR format. Must be exactly 12 numeric digits.', 400);
                }

                // Check for duplicate claimed UTR
                const allOrders = await dataService.getOrders();
                const duplicate = allOrders.find(o => 
                    (o.orderId !== order.orderId && o.id !== order.orderId) &&
                    (o.paymentId === `UTR-${cleanUtr}` || o.utr === cleanUtr || o.paymentId === cleanUtr) &&
                    ['completed', 'verified', 'paid'].includes((o.paymentStatus || '').toLowerCase())
                );
                if (duplicate) {
                    return errorResponse(res, 'This UTR number has already been registered with another order.', 409);
                }
            }

            const note = cleanUtr ? `UPI payment completed by customer (UTR: ${cleanUtr})` : (order.statusHistory?.[order.statusHistory.length - 1]?.note || 'Payment verified and confirmed by customer');
            const paymentId = cleanUtr ? `UTR-${cleanUtr}` : (order.paymentId || `UPI-${Date.now()}`);
            const transactionId = cleanUtr || order.transactionId || paymentId;

            const updatedOrder = await dataService.updateOrderStatus(
                orderId,
                'Verified',
                'Completed',
                note,
                paymentId,
                {
                    status: 'Verified',
                    orderStatus: 'Verified',
                    paymentStatus: 'Completed',
                    paymentId: paymentId,
                    transactionId: transactionId,
                    utr: cleanUtr || order.utr || undefined
                }
            );
            logger.info(`Customer payment confirmed for order ${orderId} -> status: 'Verified', paymentStatus: 'Completed', paymentId: ${paymentId}`);

            sseService.notifyPaymentCompleted(orderId, {
                paymentId,
                transactionId,
                paymentStatus: 'Completed',
                status: 'Verified',
                order: updatedOrder
            });

            // Instant Automated PDF Invoice Dispatch to WhatsApp
            const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
            const host = req.get('host') || 'localhost:5000';
            const baseUrl = `${protocol}://${host}`;
            dispatchService.queueVerificationDispatch(updatedOrder || order, baseUrl);

            return res.json({
                success: true,
                message: 'Payment verified and recorded successfully!',
                order: updatedOrder
            });
        } catch (err) {
            logger.error('Failed to confirm customer payment:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Track Order by Order ID or Phone (Public)
     */
    async trackOrder(req, res) {
        try {
            const { id } = req.params;
            if (!id) {
                return errorResponse(res, 'Order ID is required', 400);
            }

            const order = await dataService.getOrderById(id.trim());
            if (!order) {
                return errorResponse(res, 'No order found matching the provided Order ID.', 404);
            }

            return successResponse(res, {
                orderId: order.orderId,
                customer: order.customer,
                customerName: order.customer?.name,
                status: order.status || (['Completed', 'Verified', 'Paid'].includes(order.paymentStatus) ? 'Verified' : (order.orderStatus || 'Pending')),
                orderStatus: order.orderStatus || order.status || 'Pending',
                paymentStatus: order.paymentStatus || 'Pending',
                paymentMethod: order.paymentMethod || 'UPI',
                paymentId: order.paymentId || '',
                amount: order.amount,
                items: order.items,
                createdAt: order.createdAt,
                reconciliationStatus: order.reconciliationStatus || null,
                utr: order.utr || null,
                statusHistory: order.statusHistory || []
            }, 'Order found');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Update Order Status (Admin Only)
     */
    async updateOrderStatus(req, res) {
        try {
            const { orderId, status, paymentStatus, note } = req.body;

            if (!orderId || (!status && !paymentStatus)) {
                return errorResponse(res, 'Missing orderId, status, or paymentStatus', 400);
            }

            if (status) {
                const validStatuses = ['Pending', 'Packed', 'Shipped', 'Delivered', 'Cancelled'];
                if (!validStatuses.includes(status)) {
                    return errorResponse(res, `Invalid status. Must be one of: ${validStatuses.join(', ')}`, 400);
                }
            }

            if (paymentStatus) {
                const validPaymentStatuses = ['Pending', 'Verified', 'Completed', 'Paid', 'Failed', 'Refunded'];
                if (!validPaymentStatuses.includes(paymentStatus)) {
                    return errorResponse(res, `Invalid paymentStatus. Must be one of: ${validPaymentStatuses.join(', ')}`, 400);
                }
            }

            const updatedOrder = await dataService.updateOrderStatus(orderId, status, paymentStatus, note);
            if (!updatedOrder) {
                return errorResponse(res, 'Order not found', 404);
            }

            logger.info(`Order ${orderId} updated - Fulfillment: ${status || 'unchanged'}, Payment: ${paymentStatus || 'unchanged'}`);
            return res.json({ success: true, message: 'Status updated successfully', order: updatedOrder });
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Submit a 7-Day Return Request (Public / Customer)
     * Strictly verifies order ownership, delivery status, and 7-calendar-day return window.
     */
    async requestReturn(req, res) {
        try {
            const { orderId, phone, reason, comments } = req.body;

            // 1. Validate required inputs
            if (!orderId || !orderId.trim()) {
                return errorResponse(res, 'Please provide a valid Order ID.', 400);
            }
            if (!phone || !phone.trim()) {
                return errorResponse(res, 'Please provide the registered phone number associated with this order.', 400);
            }
            if (!reason || !reason.trim()) {
                return errorResponse(res, 'Please select or provide a reason for the return / exchange request.', 400);
            }

            // 2. Format and validate phone (at least 10 digits)
            const cleanInputPhone = phone.replace(/\D/g, '').slice(-10);
            if (cleanInputPhone.length < 10) {
                return errorResponse(res, 'Please enter a valid 10-digit mobile number.', 400);
            }

            // 3. Fetch Order from database
            const order = await dataService.getOrderById(orderId.trim());
            if (!order) {
                return errorResponse(res, 'No order found matching the provided Order ID. Please check and try again.', 404);
            }

            // 4. Verify customer phone ownership (prevent unauthorized probes / return tampering)
            const cleanOrderPhone = (order.customer?.phone || '').replace(/\D/g, '').slice(-10);
            if (cleanInputPhone !== cleanOrderPhone) {
                return errorResponse(res, 'Verification failed: The phone number provided does not match our records for this order.', 403);
            }

            // 5. Payment check: Cannot return cancelled or failed payment orders
            const pStatus = (order.paymentStatus || '').toLowerCase();
            if (pStatus === 'failed') {
                return errorResponse(res, 'Cannot request return: Payment for this order was not completed.', 400);
            }

            // 6. Delivery Status check: Order must be delivered
            const currentStatus = order.orderStatus || order.status || 'Pending';
            if (currentStatus.toLowerCase() !== 'delivered') {
                return errorResponse(res, `Returns can only be requested for delivered orders. Current order fulfillment status is "${currentStatus}".`, 400);
            }

            // 7. Calculate delivery date and check 7-calendar-day window
            let deliveryDate = null;
            if (order.deliveredAt) {
                deliveryDate = new Date(order.deliveredAt);
            } else if (Array.isArray(order.statusHistory)) {
                const delEntry = order.statusHistory.slice().reverse().find(s => (s.status || '').toLowerCase() === 'delivered');
                if (delEntry && delEntry.updatedAt) {
                    deliveryDate = new Date(delEntry.updatedAt);
                }
            }
            if (!deliveryDate || isNaN(deliveryDate.getTime())) {
                deliveryDate = new Date(order.updatedAt || order.createdAt);
            }

            const RETURN_WINDOW_DAYS = parseInt(process.env.RETURN_WINDOW_DAYS, 10) || 7;
            const now = Date.now();
            const elapsedMs = now - deliveryDate.getTime();
            const elapsedDays = elapsedMs / (1000 * 60 * 60 * 24);

            if (elapsedDays > RETURN_WINDOW_DAYS) {
                const deliveredDateStr = deliveryDate.toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                });
                return errorResponse(res, `The 7-calendar-day return window for this order has expired. Order was delivered on ${deliveredDateStr}.`, 400);
            }

            // 8. Prevent duplicate return requests for the same order
            if (order.returnRequest && order.returnRequest.status) {
                const existingReqDate = new Date(order.returnRequest.requestedAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                });
                return errorResponse(res, `A return request has already been submitted for this order on ${existingReqDate} (Status: ${order.returnRequest.status}). Please await support review.`, 409);
            }

            // 9. Construct and persist return request
            const returnPayload = {
                returnId: 'RET-' + Date.now(),
                status: 'Requested',
                reason: reason.trim(),
                customerPhone: cleanInputPhone,
                customerName: order.customer?.name || '',
                comments: (comments || '').trim(),
                requestedAt: new Date().toISOString(),
                deliveryDate: deliveryDate.toISOString(),
                items: order.items || []
            };

            const updatedOrder = await dataService.createReturnRequest(order.orderId, returnPayload);
            logger.info(`Return request ${returnPayload.returnId} successfully recorded for order ${order.orderId} (Customer: ${order.customer?.name})`);

            return res.status(201).json({
                success: true,
                message: 'Your return request has been submitted successfully! Our support team will review your request within 24-48 business hours.',
                data: {
                    returnId: returnPayload.returnId,
                    orderId: order.orderId,
                    status: returnPayload.status,
                    reason: returnPayload.reason,
                    requestedAt: returnPayload.requestedAt,
                    deliveryDate: returnPayload.deliveryDate
                }
            });
        } catch (err) {
            logger.error('Failed to submit return request:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Check Return Eligibility (Public / Customer)
     */
    async checkReturnEligibility(req, res) {
        try {
            const { id } = req.params;
            const { phone } = req.query;

            if (!id || !id.trim()) {
                return errorResponse(res, 'Order ID is required', 400);
            }

            const order = await dataService.getOrderById(id.trim());
            if (!order) {
                return errorResponse(res, 'No order found matching the provided Order ID.', 404);
            }

            if (phone) {
                const cleanInputPhone = phone.replace(/\D/g, '').slice(-10);
                const cleanOrderPhone = (order.customer?.phone || '').replace(/\D/g, '').slice(-10);
                if (cleanInputPhone !== cleanOrderPhone) {
                    return errorResponse(res, 'Verification failed: Phone number does not match this order.', 403);
                }
            }

            const currentStatus = order.orderStatus || order.status || 'Pending';
            const isDelivered = currentStatus.toLowerCase() === 'delivered';

            let deliveryDate = null;
            if (order.deliveredAt) {
                deliveryDate = new Date(order.deliveredAt);
            } else if (Array.isArray(order.statusHistory)) {
                const delEntry = order.statusHistory.slice().reverse().find(s => (s.status || '').toLowerCase() === 'delivered');
                if (delEntry && delEntry.updatedAt) {
                    deliveryDate = new Date(delEntry.updatedAt);
                }
            }

            const RETURN_WINDOW_DAYS = parseInt(process.env.RETURN_WINDOW_DAYS, 10) || 7;
            let isWithinWindow = false;
            let daysRemaining = 0;

            if (isDelivered && deliveryDate) {
                const elapsedDays = (Date.now() - deliveryDate.getTime()) / (1000 * 60 * 60 * 24);
                if (elapsedDays <= RETURN_WINDOW_DAYS) {
                    isWithinWindow = true;
                    daysRemaining = Math.max(0, Math.ceil(RETURN_WINDOW_DAYS - elapsedDays));
                }
            }

            const hasExistingReturn = Boolean(order.returnRequest && order.returnRequest.status);

            const isEligible = isDelivered && isWithinWindow && !hasExistingReturn;

            return successResponse(res, {
                orderId: order.orderId,
                orderStatus: currentStatus,
                isDelivered,
                deliveredAt: deliveryDate ? deliveryDate.toISOString() : null,
                isWithinWindow,
                daysRemaining,
                hasExistingReturn,
                existingReturn: order.returnRequest || null,
                isEligible,
                policy: '7-calendar-day return window from delivery for unworn, tagged items'
            }, 'Return eligibility evaluated');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    }
};

module.exports = orderController;
