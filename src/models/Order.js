const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
    productId: {
        type: String,
        required: true
    },
    name: {
        type: String,
        required: true
    },
    price: {
        type: Number,
        required: true
    },
    size: {
        type: String,
        required: true,
        enum: ['S', 'M', 'L', 'XL', 'XXL', 'Standard']
    },
    quantity: {
        type: Number,
        required: true,
        min: 1
    }
}, { _id: false });

const orderSchema = new mongoose.Schema({
    orderId: {
        type: String,
        required: true,
        unique: true
    },
    customer: {
        name: { type: String, required: true, trim: true },
        phone: { type: String, required: true, trim: true },
        address: { type: String, required: true, trim: true },
        city: { type: String, required: true, trim: true },
        pincode: { type: String, required: true, trim: true }
    },
    items: [orderItemSchema],
    amount: {
        type: Number,
        required: true,
        min: 0
    },
    currency: {
        type: String,
        default: 'INR'
    },
    paymentMethod: {
        type: String,
        default: 'Razorpay (Online Payment)'
    },
    paymentId: {
        type: String,
        default: ''
    },
    razorpayOrderId: {
        type: String,
        default: ''
    },
    razorpaySignature: {
        type: String,
        default: ''
    },
    paymentStatus: {
        type: String,
        enum: ['Pending', 'Verified', 'Completed', 'Paid', 'Failed', 'Refunded'],
        default: 'Pending'
    },
    orderStatus: {
        type: String,
        enum: ['Pending', 'Confirmed', 'Verified', 'Packed', 'Shipped', 'Delivered', 'Cancelled'],
        default: 'Pending'
    },
    status: {
        type: String,
        default: 'Pending'
    },
    utr: {
        type: String,
        default: ''
    },
    transactionId: {
        type: String,
        default: ''
    },
    reconciliationStatus: {
        type: String,
        default: null
    },
    utrSubmissionTime: {
        type: Date
    },
    invoiceDispatched: {
        type: Boolean,
        default: false
    },
    invoiceDispatchedAt: {
        type: Date
    },
    invoiceRecipientPhone: {
        type: String,
        default: ''
    },
    invoicePdfUrl: {
        type: String,
        default: ''
    },
    dispatchProvider: {
        type: String,
        default: ''
    },
    deliveredAt: {
        type: Date
    },
    returnRequest: {
        returnId: { type: String },
        status: {
            type: String,
            enum: ['Requested', 'Approved', 'Rejected', 'Completed'],
            default: 'Requested'
        },
        reason: { type: String },
        customerPhone: { type: String },
        customerName: { type: String },
        comments: { type: String },
        requestedAt: { type: Date, default: Date.now },
        deliveryDate: { type: Date }
    },
    statusHistory: [{
        status: String,
        updatedAt: { type: Date, default: Date.now },
        note: String
    }]
}, {
    timestamps: true
});

orderSchema.index({ 'customer.phone': 1 });
orderSchema.index({ createdAt: -1 });

module.exports = mongoose.models.Order || mongoose.model('Order', orderSchema);
