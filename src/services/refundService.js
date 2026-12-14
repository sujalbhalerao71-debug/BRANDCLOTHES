const { razorpayInstance, isRazorpayConfigured } = require('../config/razorpay');
const logger = require('../utils/logger');

// In-memory mutex map to guarantee refund idempotency during concurrent execution
const refundLocks = new Map();

const refundService = {
    /**
     * Calculate server-verified refundable amount for returned items
     * 
     * @param {Object} order - Full order record
     * @param {Array} returnItems - Items being returned with quantity and price
     * @returns {Object} Calculation details
     */
    calculateRefundAmount(order, returnItems = []) {
        if (!order) {
            throw new Error('Order data is required for refund calculation');
        }

        // Sum price of returned items
        let returnedItemsTotal = 0;
        const validatedItems = [];

        for (const rItem of returnItems) {
            const orderItem = (order.items || []).find(oi => 
                (oi.productId && oi.productId.toString() === (rItem.productId || rItem.id || '').toString()) ||
                (oi.name && oi.name === rItem.name)
            );

            const unitPrice = orderItem ? Number(orderItem.price || 0) : Number(rItem.price || 0);
            const qty = Math.max(1, parseInt(rItem.quantity, 10) || 1);
            const lineTotal = unitPrice * qty;

            returnedItemsTotal += lineTotal;
            validatedItems.push({
                productId: rItem.productId || orderItem?.productId || '',
                name: rItem.name || orderItem?.name || 'Apparel Item',
                size: rItem.size || orderItem?.size || 'Standard',
                quantity: qty,
                price: unitPrice,
                lineTotal
            });
        }

        const totalOrderAmount = Number(order.amount || 0);
        // Calculate already refunded total across previous completed refunds on this order
        const previousRefundsTotal = Number(order.refundedAmount || 0);
        const remainingRefundableBalance = Math.max(0, totalOrderAmount - previousRefundsTotal);

        // Cap calculated refund at remaining balance
        const finalRefundAmount = Math.min(returnedItemsTotal, remainingRefundableBalance);

        return {
            totalOrderAmount,
            previousRefundsTotal,
            remainingRefundableBalance,
            calculatedItemTotal: Math.round(returnedItemsTotal * 100) / 100,
            finalRefundAmount: Math.round(finalRefundAmount * 100) / 100,
            validatedItems
        };
    },

    /**
     * Process real refund using Razorpay API or Manual confirmation for COD
     * 
     * @param {Object} params
     * @param {Object} params.returnRequest - The return request object
     * @param {Object} params.order - The associated order object
     * @param {string} params.adminUser - Admin username initiating the refund
     * @param {string} [params.manualReference] - For manual/COD refunds: Bank/UPI transaction ref
     * @param {string} [params.manualNotes] - Optional administrative notes
     * @returns {Promise<Object>} Refund outcome result
     */
    async executeRefund({ returnRequest, order, adminUser, manualReference = '', manualNotes = '' }) {
        if (!returnRequest || !order) {
            throw new Error('Return request and order records are required to process refund');
        }

        const returnId = returnRequest.returnId;

        // Idempotency check: prevent duplicate simultaneous calls
        if (refundLocks.has(returnId)) {
            throw new Error(`A refund operation is currently in progress for Return #${returnId}. Please wait.`);
        }

        if (returnRequest.refund && ['Completed', 'COMPLETED'].includes(returnRequest.refund.status)) {
            throw new Error(`Refund has already been completed for Return #${returnId} with Reference: ${returnRequest.refund.providerRefundId}`);
        }

        refundLocks.set(returnId, Date.now());

        try {
            // 1. Verify that Return Request is in an eligible status (Developer Approval strictly enforced)
            const currentReturnStatus = returnRequest.status;
            const eligibleStatuses = ['APPROVED', 'Approved', 'Item Received', 'Return Pickup Pending', 'Refund Processing'];
            if (!eligibleStatuses.includes(currentReturnStatus)) {
                throw new Error(`Cannot process refund: Return status is "${currentReturnStatus}". Returns must be approved by developer before issuing refund.`);
            }

            // 2. Strict Payment Status Check
            const paymentStatus = (order.paymentStatus || '').toLowerCase();
            const verifiedStatuses = ['verified', 'completed', 'paid'];
            const isOnlinePaid = verifiedStatuses.includes(paymentStatus);

            const methodStr = (order.paymentMethod || '').toLowerCase();
            const isCod = methodStr.includes('cod') || methodStr.includes('cash on delivery');

            if (!isOnlinePaid && !isCod) {
                throw new Error(`Cannot issue refund: Order payment status is "${order.paymentStatus}". Refunds can only be issued for verified or completed payments.`);
            }

            // 3. Compute server-side verified refund amount
            const calc = this.calculateRefundAmount(order, returnRequest.items || []);
            const refundAmount = calc.finalRefundAmount;

            if (refundAmount <= 0) {
                throw new Error(`Calculated refund amount is ₹0.00. The order may have already been fully refunded or items have zero value.`);
            }

            if (refundAmount > calc.remainingRefundableBalance) {
                throw new Error(`Requested refund amount (₹${refundAmount}) exceeds the remaining refundable balance of ₹${calc.remainingRefundableBalance}.`);
            }

            let providerResult = null;
            const refundIdempotencyKey = `REF-${returnId}-${Date.now()}`;

            // Case A: Cash on Delivery or Manual Payment method
            if (isCod || methodStr.includes('manual') || methodStr.includes('upi')) {
                if (!manualReference || !manualReference.trim()) {
                    throw new Error(`For ${order.paymentMethod} orders, a verified Bank/UPI Transaction Reference or UTR Number is required to record the refund.`);
                }

                providerResult = {
                    provider: 'manual_settlement',
                    status: 'Completed',
                    providerRefundId: manualReference.trim(),
                    amount: refundAmount,
                    currency: 'INR',
                    processedAt: new Date().toISOString(),
                    note: manualNotes || `Manual refund confirmed by admin ${adminUser} via Bank/UPI transfer`
                };

                logger.info(`[MANUAL REFUND] Recorded for Return #${returnId} (Order #${order.orderId}): Amount ₹${refundAmount}, Ref: ${manualReference}`);
            } 
            // Case B: Online Razorpay Payment
            else {
                const paymentId = order.paymentId || order.transactionId;

                if (!paymentId) {
                    throw new Error(`Order #${order.orderId} does not have a recorded payment ID for online refund.`);
                }

                // If payment ID is not a real gateway payment ID (e.g. simulated PAY-...), check whether gateway is configured
                if (!paymentId.startsWith('pay_')) {
                    // If credentials or test order has non-gateway ID, we require manual settlement reference or throw clear error
                    if (manualReference && manualReference.trim()) {
                        providerResult = {
                            provider: 'manual_gateway_reconciliation',
                            status: 'Completed',
                            providerRefundId: manualReference.trim(),
                            amount: refundAmount,
                            currency: 'INR',
                            processedAt: new Date().toISOString(),
                            note: manualNotes || `Payment ID was non-gateway format (${paymentId}). Manual reconciliation confirmed with Ref: ${manualReference}`
                        };
                    } else {
                        throw new Error(`Order payment ID is '${paymentId}'. Real Razorpay refund requires a valid captured payment ID (e.g., pay_...). If this was tested locally or offline, provide a manual transaction reference to complete the refund.`);
                    }
                } else {
                    // Call real Razorpay Refund API
                    if (!isRazorpayConfigured() || !razorpayInstance) {
                        throw new Error(`Razorpay credentials are not properly configured in .env (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET required).`);
                    }

                    try {
                        const amountInPaise = Math.round(refundAmount * 100);
                        logger.info(`[RAZORPAY REFUND INITIATED] Payment: ${paymentId}, Amount: ₹${refundAmount} (${amountInPaise} paise) for Return #${returnId}`);

                        const rzpResponse = await razorpayInstance.payments.refund(paymentId, {
                            amount: amountInPaise,
                            speed: 'normal',
                            notes: {
                                returnId,
                                orderId: order.orderId,
                                processedBy: adminUser
                            },
                            receipt: refundIdempotencyKey
                        });

                        logger.info(`[RAZORPAY REFUND SUCCESS] Response: ${JSON.stringify(rzpResponse)}`);

                        const isProcessed = rzpResponse.status === 'processed';
                        providerResult = {
                            provider: 'razorpay',
                            status: isProcessed ? 'Completed' : 'Processing',
                            providerRefundId: rzpResponse.id || `rfnd_${Date.now()}`,
                            amount: (rzpResponse.amount || amountInPaise) / 100,
                            currency: rzpResponse.currency || 'INR',
                            processedAt: new Date().toISOString(),
                            rawResponse: rzpResponse
                        };
                    } catch (rzpErr) {
                        logger.error(`[RAZORPAY REFUND ERROR] Payment: ${paymentId}:`, rzpErr);
                        const errDesc = rzpErr.error?.description || rzpErr.message || 'Razorpay refund execution failed';
                        throw new Error(`Payment Gateway Error: ${errDesc}`);
                    }
                }
            }

            return {
                success: true,
                returnId,
                orderId: order.orderId,
                amount: refundAmount,
                status: providerResult.status,
                provider: providerResult.provider,
                providerRefundId: providerResult.providerRefundId,
                processedAt: providerResult.processedAt,
                processedBy: adminUser,
                idempotencyKey: refundIdempotencyKey,
                note: providerResult.note || ''
            };
        } finally {
            refundLocks.delete(returnId);
        }
    }
};

module.exports = refundService;

