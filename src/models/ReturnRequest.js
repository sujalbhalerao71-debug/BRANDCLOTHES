const mongoose = require('mongoose');

const returnedItemSchema = new mongoose.Schema({
    productId: { type: String, required: true },
    name: { type: String, required: true },
    size: { type: String, default: 'Standard' },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
    image: { type: String, default: '' },
    returnReason: { type: String, default: '' }
}, { _id: false });

const notificationLogSchema = new mongoose.Schema({
    event: { type: String, required: true },
    recipient: { type: String, required: true },
    provider: { type: String, default: 'simulated' },
    messageId: { type: String, default: '' },
    status: { type: String, enum: ['sent', 'delivered', 'failed', 'unconfigured_fallback', 'pending'], default: 'pending' },
    timestamp: { type: Date, default: Date.now },
    error: { type: String, default: '' },
    messageText: { type: String, default: '' }
}, { _id: false });

const returnRequestSchema = new mongoose.Schema({
    returnId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    orderId: {
        type: String,
        required: true,
        index: true
    },
    customerId: {
        type: String,
        default: ''
    },
    customer: {
        name: { type: String, required: true, trim: true },
        phone: { type: String, required: true, trim: true },
        email: { type: String, trim: true, default: '' },
        address: { type: String, default: '' }
    },
    items: [returnedItemSchema],
    returnReason: {
        type: String,
        required: true,
        enum: [
            'Wrong product received',
            'Damaged or defective product',
            'Size or fitting issue',
            'Different product received',
            'Product quality issue',
            'Other'
        ]
    },
    customerComments: {
        type: String,
        trim: true,
        default: ''
    },
    proofImages: [{
        type: String
    }],
    status: {
        type: String,
        enum: [
            'Return Requested',
            'Under Review',
            'Approved',
            'Rejected',
            'Return Pickup Pending',
            'Item Received',
            'Refund Processing',
            'Refund Completed',
            'Return Cancelled'
        ],
        default: 'Return Requested',
        index: true
    },
    deliveryDate: {
        type: Date
    },
    approvalDetails: {
        approvedBy: { type: String, default: '' },
        approvedAt: { type: Date },
        note: { type: String, default: '' }
    },
    rejectionDetails: {
        rejectedBy: { type: String, default: '' },
        rejectedAt: { type: Date },
        reason: { type: String, default: '' }
    },
    logisticsDetails: {
        pickupScheduledAt: { type: Date },
        pickupCompletedAt: { type: Date },
        itemReceivedAt: { type: Date },
        courierPartner: { type: String, default: '' },
        trackingNumber: { type: String, default: '' }
    },
    refund: {
        amount: { type: Number, default: 0, min: 0 },
        currency: { type: String, default: 'INR' },
        method: { type: String, default: 'Razorpay' },
        paymentId: { type: String, default: '' },
        providerRefundId: { type: String, default: '' },
        status: {
            type: String,
            enum: ['None', 'Pending', 'Processing', 'Completed', 'Failed'],
            default: 'None'
        },
        processedAt: { type: Date },
        failureReason: { type: String, default: '' },
        idempotencyKey: { type: String, default: '' },
        processedBy: { type: String, default: '' }
    },
    originalPayment: {
        method: { type: String, default: '' },
        paymentStatus: { type: String, default: '' },
        paymentId: { type: String, default: '' },
        totalOrderAmount: { type: Number, default: 0 }
    },
    statusHistory: [{
        status: { type: String, required: true },
        updatedAt: { type: Date, default: Date.now },
        updatedBy: { type: String, default: 'Customer' },
        note: { type: String, default: '' }
    }],
    notificationHistory: [notificationLogSchema]
}, {
    timestamps: true
});

returnRequestSchema.index({ createdAt: -1 });
returnRequestSchema.index({ 'customer.phone': 1 });

module.exports = mongoose.models.ReturnRequest || mongoose.model('ReturnRequest', returnRequestSchema);

