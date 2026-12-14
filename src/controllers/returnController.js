const dataService = require('../services/dataService');
const refundService = require('../services/refundService');
const whatsappService = require('../services/whatsappService');
const { successResponse, errorResponse } = require('../utils/apiResponse');
const logger = require('../utils/logger');

const RETURN_REASONS = [
    'Wrong product received',
    'Damaged or defective product',
    'Size or fitting issue',
    'Different product received',
    'Product quality issue',
    'Other'
];

const returnController = {
    /**
     * Submit a Return Request (Customer / Public with Phone Verification)
     */
    async createReturnRequest(req, res) {
        try {
            let { orderId, phone, reason, comments, items } = req.body;

            // Handle optional photo upload from multer
            let proofImage = '';
            if (req.file) {
                proofImage = `/uploads/${req.file.filename}`;
            }

            // Parse items if passed as JSON string (from multipart form data)
            if (typeof items === 'string') {
                try {
                    items = JSON.parse(items);
                } catch (e) {
                    items = null;
                }
            }

            // 1. Validate required fields
            if (!orderId || !orderId.trim()) {
                return errorResponse(res, 'Order ID is required to request a return.', 400);
            }
            orderId = orderId.trim();

            if (!reason || !reason.trim()) {
                return errorResponse(res, 'Please select a reason for the return.', 400);
            }
            reason = reason.trim();

            // Validate reason against approved list or custom
            const matchedReason = RETURN_REASONS.find(r => r.toLowerCase() === reason.toLowerCase()) || reason;

            // 2. Fetch Order from database
            const order = await dataService.getOrderById(orderId);
            if (!order) {
                return errorResponse(res, 'No order found matching the provided Order ID.', 404);
            }

            // 3. Ownership Verification
            const customerPhone = phone || req.user?.phone || order.customer?.phone || '';
            const cleanInputPhone = customerPhone.replace(/\D/g, '').slice(-10);
            const cleanOrderPhone = (order.customer?.phone || '').replace(/\D/g, '').slice(-10);

            // If user authenticated, verify identity
            if (req.user) {
                const userEmail = (req.user.email || '').toLowerCase().trim();
                const orderEmail = (order.customer?.email || '').toLowerCase().trim();
                const isPhoneMatch = cleanInputPhone && cleanOrderPhone && cleanInputPhone === cleanOrderPhone;
                const isEmailMatch = userEmail && orderEmail && userEmail === orderEmail;
                const isUserMatch = req.user.id && (order.userId === req.user.id || order.customer?.userId === req.user.id);

                if (!isPhoneMatch && !isEmailMatch && !isUserMatch) {
                    return errorResponse(res, 'Verification failed: This order does not belong to your account.', 403);
                }
            } else {
                // Public / Guest: Phone must match exactly
                if (!cleanInputPhone || cleanInputPhone.length < 10) {
                    return errorResponse(res, 'Please provide a valid 10-digit registered phone number.', 400);
                }
                if (cleanInputPhone !== cleanOrderPhone) {
                    return errorResponse(res, 'Verification failed: The phone number provided does not match our records for this order.', 403);
                }
            }

            // 4. Duplicate Check First: Prevent duplicate return requests for the same order
            const existingReturns = await dataService.getReturnsByOrderId(order.orderId);
            const activeReturn = existingReturns.find(r => 
                !['rejected', 'return cancelled'].includes((r.status || '').toLowerCase())
            );

            if (activeReturn) {
                const existingReqDate = new Date(activeReturn.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                });
                return errorResponse(res, `A return request [${activeReturn.returnId}] has already been submitted for this order on ${existingReqDate} (Status: ${activeReturn.status}). Duplicate requests are not permitted.`, 409);
            }

            // 5. Payment check: Cannot return cancelled or failed payment orders
            const pStatus = (order.paymentStatus || '').toLowerCase();
            if (pStatus === 'failed') {
                return errorResponse(res, 'Cannot request return: Payment for this order was not completed.', 400);
            }

            // 6. Delivery Status check: Order must be delivered
            const currentStatus = order.orderStatus || order.status || 'Pending';
            if (currentStatus.toLowerCase() !== 'delivered') {
                return errorResponse(res, `Returns can only be requested for delivered orders. Current order status is "${currentStatus}".`, 400);
            }

            // 7. Calculate delivery date and check 7-calendar-day policy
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

            // 8. Process & Validate Returned Items (support partial returns)
            const orderItems = order.items || [];
            let returnItems = [];

            if (Array.isArray(items) && items.length > 0) {
                for (const item of items) {
                    const matchedItem = orderItems.find(oi => 
                        (oi.productId && (oi.productId === item.productId || oi.productId === item.id)) ||
                        (oi.name && oi.name === item.name)
                    );

                    if (matchedItem) {
                        const qty = Math.min(
                            Math.max(1, parseInt(item.quantity, 10) || 1),
                            matchedItem.quantity || 1
                        );
                        returnItems.push({
                            productId: matchedItem.productId || matchedItem.id || 'ITEM',
                            name: matchedItem.name,
                            size: item.size || matchedItem.size || 'Standard',
                            quantity: qty,
                            price: Number(matchedItem.price || 0),
                            image: matchedItem.image || '',
                            returnReason: item.returnReason || matchedReason
                        });
                    }
                }
            }

            // Fallback: If no specific items selected, default to all items in the order
            if (returnItems.length === 0) {
                returnItems = orderItems.map(oi => ({
                    productId: oi.productId || oi.id || 'ITEM',
                    name: oi.name,
                    size: oi.size || 'Standard',
                    quantity: oi.quantity || 1,
                    price: Number(oi.price || 0),
                    image: oi.image || '',
                    returnReason: matchedReason
                }));
            }

            // 9. Calculate initial refundable amount snapshot
            const refundCalc = refundService.calculateRefundAmount(order, returnItems);

            // 10. Construct & save Return Request
            const returnId = 'RET-' + Date.now();
            const returnPayload = {
                returnId,
                orderId: order.orderId,
                customerId: req.user?.id || order.userId || '',
                customer: {
                    name: order.customer?.name || 'Customer',
                    phone: order.customer?.phone || cleanInputPhone,
                    email: order.customer?.email || req.user?.email || '',
                    address: `${order.customer?.address || ''}, ${order.customer?.city || ''} ${order.customer?.pincode || ''}`.trim()
                },
                items: returnItems,
                returnReason: matchedReason,
                customerComments: (comments || '').trim(),
                proofImages: proofImage ? [proofImage] : [],
                status: 'PENDING',
                deliveryDate: deliveryDate.toISOString(),
                approvalDetails: {
                    approvedBy: '',
                    approvedAt: null,
                    note: ''
                },
                rejectionDetails: {
                    rejectedBy: '',
                    rejectedAt: null,
                    reason: ''
                },
                refund: {
                    amount: refundCalc.finalRefundAmount,
                    currency: 'INR',
                    method: order.paymentMethod?.toLowerCase().includes('cod') ? 'Manual Bank Transfer' : 'Razorpay',
                    paymentId: order.paymentId || order.transactionId || '',
                    providerRefundId: '',
                    status: 'None',
                    failureReason: '',
                    idempotencyKey: ''
                },
                originalPayment: {
                    method: order.paymentMethod || 'Razorpay',
                    paymentStatus: order.paymentStatus || 'Verified',
                    paymentId: order.paymentId || '',
                    totalOrderAmount: Number(order.amount || 0)
                },
                updatedBy: req.user?.name || order.customer?.name || 'Customer',
                note: `Return submitted for ${returnItems.length} item(s) - Reason: ${matchedReason}`
            };

            const savedReturn = await dataService.createReturn(returnPayload);
            logger.info(`[RETURN SUBMITTED] Return #${returnId} created for Order #${order.orderId} (Customer: ${order.customer?.name})`);

            // 11. Send EVENT 1: Return Request Submitted WhatsApp notification asynchronously
            try {
                const notifLog = await whatsappService.sendNotification('RETURN_REQUEST_SUBMITTED', {
                    customerName: order.customer?.name,
                    customerPhone: order.customer?.phone,
                    orderId: order.orderId,
                    returnId,
                    items: returnItems,
                    reason: matchedReason
                });
                await dataService.recordNotification(returnId, notifLog);
            } catch (notifErr) {
                logger.warn(`WhatsApp dispatch error for return ${returnId}:`, notifErr.message);
            }

            return res.status(201).json({
                success: true,
                message: 'Your return request has been submitted successfully and is currently pending developer approval.',
                data: {
                    returnId: savedReturn.returnId,
                    orderId: savedReturn.orderId,
                    status: savedReturn.status,
                    reason: savedReturn.returnReason,
                    items: savedReturn.items,
                    estimatedRefundAmount: refundCalc.finalRefundAmount,
                    requestedAt: savedReturn.createdAt
                }
            });
        } catch (err) {
            logger.error('Failed to create return request:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Check Return Eligibility for an Order (Public / Customer)
     */
    async checkReturnEligibility(req, res) {
        try {
            const orderId = req.params.orderId || req.params.id;
            const { phone } = req.query;

            if (!orderId || !orderId.trim()) {
                return errorResponse(res, 'Order ID is required', 400);
            }

            const order = await dataService.getOrderById(orderId.trim());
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

            const existingReturns = await dataService.getReturnsByOrderId(order.orderId);
            const activeReturn = existingReturns.find(r => !['Rejected', 'Return Cancelled'].includes(r.status));
            const hasExistingReturn = Boolean(activeReturn);

            const isEligible = isDelivered && isWithinWindow && !hasExistingReturn;

            return successResponse(res, {
                orderId: order.orderId,
                orderStatus: currentStatus,
                isDelivered,
                deliveredAt: deliveryDate ? deliveryDate.toISOString() : null,
                isWithinWindow,
                daysRemaining,
                hasExistingReturn,
                existingReturn: activeReturn || null,
                isEligible,
                items: order.items || [],
                reasons: RETURN_REASONS,
                policy: '7-calendar-day return window from delivery for unworn, tagged items'
            }, 'Return eligibility evaluated');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Get Customer's Returns (Authenticated Customer)
     */
    async getMyReturns(req, res) {
        try {
            const user = req.user;
            if (!user) {
                return errorResponse(res, 'Authentication required', 401);
            }

            const userPhone = user.phone || '';
            const userEmail = user.email || '';
            const userId = user.id || user._id || '';

            const returns = await dataService.getReturnsByCustomer(userPhone, userEmail, userId);
            return successResponse(res, returns, 'Customer returns retrieved successfully');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Get Return Details by Return ID (Customer or Admin)
     */
    async getReturnDetails(req, res) {
        try {
            const { returnId } = req.params;
            const returnDoc = await dataService.getReturnById(returnId);

            if (!returnDoc) {
                return errorResponse(res, 'Return request not found', 404);
            }

            // If user is not admin, verify ownership
            if (req.user && req.user.role !== 'admin') {
                const userPhone = (req.user.phone || '').replace(/\D/g, '').slice(-10);
                const retPhone = (returnDoc.customer?.phone || '').replace(/\D/g, '').slice(-10);
                const userEmail = (req.user.email || '').toLowerCase().trim();
                const retEmail = (returnDoc.customer?.email || '').toLowerCase().trim();

                const isOwner = (userPhone && retPhone && userPhone === retPhone) ||
                                (userEmail && retEmail && userEmail === retEmail) ||
                                (req.user.id && returnDoc.customerId === req.user.id);

                if (!isOwner) {
                    return errorResponse(res, 'Access denied: You do not own this return record.', 403);
                }
            }

            return successResponse(res, returnDoc, 'Return details retrieved');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    // ==========================================
    // ADMIN ENDPOINTS (Protected by requireAdminAuth)
    // ==========================================

    /**
     * Admin: Get all returns with filtering and search
     */
    async getAllReturns(req, res) {
        try {
            const { status, search, orderId } = req.query;
            const returns = await dataService.getReturns({ status, search, orderId });
            return successResponse(res, returns, 'Returns retrieved successfully');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Admin: Get Return & Refund Statistics
     */
    async getReturnStats(req, res) {
        try {
            const stats = await dataService.getReturnStats();
            return successResponse(res, stats, 'Return statistics retrieved');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Admin: Approve Return Request
     */
    async approveReturn(req, res) {
        try {
            const { returnId } = req.params;
            const { note = '', nextStep = '' } = req.body;
            const adminUser = req.admin?.username || 'Developer';

            const returnDoc = await dataService.getReturnById(returnId);
            if (!returnDoc) {
                return errorResponse(res, 'Return request not found', 404);
            }

            if (['APPROVED', 'Approved', 'Item Received', 'Refund Completed'].includes(returnDoc.status)) {
                return errorResponse(res, `Return #${returnId} is already ${returnDoc.status}. Duplicate approval is prevented.`, 409);
            }

            const now = new Date().toISOString();
            const updates = {
                status: 'APPROVED',
                approvalDetails: {
                    approvedBy: adminUser,
                    approvedAt: now,
                    note: note.trim()
                }
            };

            const updated = await dataService.updateReturn(
                returnId,
                updates,
                `Return approved by developer (${adminUser})${note ? ': ' + note : ''}`,
                adminUser
            );

            logger.info(`[RETURN APPROVED] Return #${returnId} approved by developer (${adminUser})`);

            // Send EVENT 2: Return Approved WhatsApp notification
            try {
                const notifLog = await whatsappService.sendNotification('RETURN_APPROVED', {
                    customerName: updated.customer?.name,
                    customerPhone: updated.customer?.phone,
                    orderId: updated.orderId,
                    returnId: updated.returnId,
                    items: updated.items,
                    nextStep: nextStep || 'Doorstep pickup will be scheduled by our courier partner within 24-48 business hours.'
                });
                await dataService.recordNotification(returnId, notifLog);
            } catch (notifErr) {
                logger.warn(`WhatsApp dispatch error on approve for ${returnId}:`, notifErr.message);
            }

            return successResponse(res, updated, 'Return request has been approved successfully');
        } catch (err) {
            logger.error('Error approving return:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Admin: Reject Return Request (Requires rejection reason)
     */
    async rejectReturn(req, res) {
        try {
            const { returnId } = req.params;
            const { reason } = req.body;
            const adminUser = req.admin?.username || 'Developer';

            if (!reason || !reason.trim()) {
                return errorResponse(res, 'A rejection reason is strictly required to reject a return.', 400);
            }

            const returnDoc = await dataService.getReturnById(returnId);
            if (!returnDoc) {
                return errorResponse(res, 'Return request not found', 404);
            }

            if (['REJECTED', 'Rejected'].includes(returnDoc.status)) {
                return errorResponse(res, `Return #${returnId} is already marked as Rejected.`, 409);
            }

            if (returnDoc.refund && ['Completed', 'COMPLETED'].includes(returnDoc.refund.status)) {
                return errorResponse(res, `Cannot reject return #${returnId}: A refund has already been completed for this request.`, 400);
            }

            const now = new Date().toISOString();
            const updates = {
                status: 'REJECTED',
                rejectionDetails: {
                    rejectedBy: adminUser,
                    rejectedAt: now,
                    reason: reason.trim()
                }
            };

            const updated = await dataService.updateReturn(
                returnId,
                updates,
                `Return rejected by developer (${adminUser}). Reason: ${reason.trim()}`,
                adminUser
            );

            logger.info(`[RETURN REJECTED] Return #${returnId} rejected by developer (${adminUser}). Reason: ${reason}`);

            // Send EVENT 3: Return Rejected WhatsApp notification
            try {
                const notifLog = await whatsappService.sendNotification('RETURN_REJECTED', {
                    customerName: updated.customer?.name,
                    customerPhone: updated.customer?.phone,
                    orderId: updated.orderId,
                    returnId: updated.returnId,
                    rejectionReason: reason.trim()
                });
                await dataService.recordNotification(returnId, notifLog);
            } catch (notifErr) {
                logger.warn(`WhatsApp dispatch error on reject for ${returnId}:`, notifErr.message);
            }

            return successResponse(res, updated, 'Return request has been rejected.');
        } catch (err) {
            logger.error('Error rejecting return:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Admin: Update Logistics Status (Pickup Pending / Item Received / Under Review)
     */
    async updateStatus(req, res) {
        try {
            const { returnId } = req.params;
            const { status, note = '', courierPartner = '', trackingNumber = '' } = req.body;
            const adminUser = req.admin?.username || 'Admin';

            const validStatuses = [
                'Under Review',
                'Approved',
                'Return Pickup Pending',
                'Item Received',
                'Refund Processing',
                'Return Cancelled'
            ];

            if (!status || !validStatuses.includes(status)) {
                return errorResponse(res, `Invalid status. Allowed: ${validStatuses.join(', ')}`, 400);
            }

            const returnDoc = await dataService.getReturnById(returnId);
            if (!returnDoc) {
                return errorResponse(res, 'Return request not found', 404);
            }

            const updates = { status };
            if (courierPartner || trackingNumber) {
                updates.logisticsDetails = {
                    ...returnDoc.logisticsDetails,
                    courierPartner: courierPartner || returnDoc.logisticsDetails?.courierPartner,
                    trackingNumber: trackingNumber || returnDoc.logisticsDetails?.trackingNumber
                };
            }

            const updated = await dataService.updateReturn(
                returnId,
                updates,
                `Status updated to "${status}" by ${adminUser}${note ? ': ' + note : ''}`,
                adminUser
            );

            // Send EVENT 4 if status is Pickup Pending or Item Received
            if (status === 'Return Pickup Pending' || status === 'Item Received') {
                try {
                    const notifLog = await whatsappService.sendNotification('RETURN_PICKUP_OR_RECEIVED', {
                        customerName: updated.customer?.name,
                        customerPhone: updated.customer?.phone,
                        orderId: updated.orderId,
                        returnId: updated.returnId,
                        status,
                        details: note || (status === 'Item Received' 
                            ? 'Your package was safely received at our facility and has entered physical inspection.'
                            : `Reverse pickup has been assigned to ${courierPartner || 'Courier'} [AWB: ${trackingNumber || 'Pending'}].`)
                    });
                    await dataService.recordNotification(returnId, notifLog);
                } catch (notifErr) {
                    logger.warn(`WhatsApp notification error on status update:`, notifErr.message);
                }
            }

            return successResponse(res, updated, `Return status updated to "${status}".`);
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Admin: Execute Real Refund (Separate Dedicated Action)
     */
    async processRefund(req, res) {
        try {
            const { returnId } = req.params;
            const { manualReference = '', manualNotes = '' } = req.body;
            const adminUser = req.admin?.username || 'Admin';

            const returnDoc = await dataService.getReturnById(returnId);
            if (!returnDoc) {
                return errorResponse(res, 'Return request not found', 404);
            }

            const order = await dataService.getOrderById(returnDoc.orderId);
            if (!order) {
                return errorResponse(res, `Associated order #${returnDoc.orderId} not found`, 404);
            }

            // Execute Refund through RefundService (calls Razorpay API or Manual COD recording)
            let refundResult;
            try {
                refundResult = await refundService.executeRefund({
                    returnRequest: returnDoc,
                    order,
                    adminUser,
                    manualReference,
                    manualNotes
                });
            } catch (refundErr) {
                logger.error(`Refund execution error for return ${returnId}:`, refundErr);

                // Record failure in return document
                await dataService.updateReturn(
                    returnId,
                    {
                        'refund.status': 'Failed',
                        'refund.failureReason': refundErr.message,
                        'refund.processedBy': adminUser
                    },
                    `Refund attempt failed: ${refundErr.message}`,
                    adminUser
                );

                // Send EVENT 7: Refund Failed notification
                try {
                    const notifLog = await whatsappService.sendNotification('REFUND_FAILED', {
                        customerName: returnDoc.customer?.name,
                        customerPhone: returnDoc.customer?.phone,
                        orderId: order.orderId,
                        returnId
                    });
                    await dataService.recordNotification(returnId, notifLog);
                } catch (e) {}

                return errorResponse(res, `Refund failed: ${refundErr.message}`, 400);
            }

            // Record completed/processing refund in database and update Order
            const updatedReturn = await dataService.recordRefund(returnId, refundResult);

            // Send EVENT 5 or EVENT 6 WhatsApp notification based on outcome
            const isCompleted = refundResult.status === 'Completed';
            const notifEvent = isCompleted ? 'REFUND_COMPLETED' : 'REFUND_INITIATED';

            try {
                const notifLog = await whatsappService.sendNotification(notifEvent, {
                    customerName: updatedReturn.customer?.name,
                    customerPhone: updatedReturn.customer?.phone,
                    orderId: updatedReturn.orderId,
                    returnId: updatedReturn.returnId,
                    refundAmount: refundResult.amount,
                    refundReference: refundResult.providerRefundId
                });
                await dataService.recordNotification(returnId, notifLog);
            } catch (notifErr) {
                logger.warn(`WhatsApp dispatch error on refund for ${returnId}:`, notifErr.message);
            }

            return successResponse(res, {
                returnId,
                orderId: order.orderId,
                amount: refundResult.amount,
                status: refundResult.status,
                provider: refundResult.provider,
                providerRefundId: refundResult.providerRefundId,
                processedAt: refundResult.processedAt
            }, `Refund of ₹${refundResult.amount} has been successfully processed via ${refundResult.provider}.`);
        } catch (err) {
            logger.error('Error processing refund:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Admin: Retry WhatsApp Notification
     */
    async retryNotification(req, res) {
        try {
            const { returnId } = req.params;
            const { event } = req.body;

            const returnDoc = await dataService.getReturnById(returnId);
            if (!returnDoc) {
                return errorResponse(res, 'Return request not found', 404);
            }

            const notifLog = await whatsappService.sendNotification(event || 'RETURN_REQUEST_SUBMITTED', {
                customerName: returnDoc.customer?.name,
                customerPhone: returnDoc.customer?.phone,
                orderId: returnDoc.orderId,
                returnId: returnDoc.returnId,
                items: returnDoc.items,
                reason: returnDoc.returnReason,
                rejectionReason: returnDoc.rejectionDetails?.reason,
                refundAmount: returnDoc.refund?.amount,
                refundReference: returnDoc.refund?.providerRefundId
            });

            await dataService.recordNotification(returnId, notifLog);

            return successResponse(res, notifLog, 'WhatsApp notification re-dispatched and logged');
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    }
};

module.exports = returnController;

