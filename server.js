const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const Razorpay = require('razorpay');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Initialize Razorpay
const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_dummyKey',
    key_secret: process.env.RAZORPAY_KEY_SECRET || 'dummySecret'
});

// Ensure directory structures exist
const uploadDir = path.join(__dirname, 'public', 'uploads');
const dataDir = path.join(__dirname, 'data');
const ordersFilePath = path.join(dataDir, 'orders.json');

if (!fs.existsSync(uploadDir)) { fs.mkdirSync(uploadDir, { recursive: true }); }
if (!fs.existsSync(dataDir)) { fs.mkdirSync(dataDir, { recursive: true }); }
if (!fs.existsSync(ordersFilePath)) { fs.writeFileSync(ordersFilePath, '[]', 'utf-8'); }

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Products API
app.use('/api/products', require('./routes/productRoutes'));

// Razorpay Order Creation API
app.post('/api/create-order', async (req, res) => {
    try {
        const { amount } = req.body;
        if (!amount || amount <= 0) {
            return res.status(400).json({ success: false, message: 'Invalid total amount.' });
        }
        const options = {
            amount: Math.round(amount * 100), // convert rupees to paise
            currency: 'INR',
            receipt: 'rcpt_' + Date.now()
        };
        const order = await razorpay.orders.create(options);
        res.json({ 
            success: true, 
            order, 
            key: process.env.RAZORPAY_KEY_ID || 'rzp_test_dummyKey' 
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Save Order API
app.post('/api/save-order', (req, res) => {
    try {
        const newOrder = req.body;
        newOrder.id = 'ORD-' + Date.now();
        newOrder.status = newOrder.status || 'Pending'; // Default status
        newOrder.createdAt = new Date().toISOString();

        const data = fs.readFileSync(ordersFilePath, 'utf-8');
        const orders = JSON.parse(data || '[]');
        orders.unshift(newOrder);

        fs.writeFileSync(ordersFilePath, JSON.stringify(orders, null, 2), 'utf-8');
        res.json({ success: true, orderId: newOrder.id });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Get All Orders (Admin) API
app.get('/api/orders', (req, res) => {
    try {
        const data = fs.readFileSync(ordersFilePath, 'utf-8');
        const orders = JSON.parse(data || '[]');
        res.json(orders);
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Update Order Status API (Working Logic Added)
app.post('/api/update-order-status', (req, res) => {
    try {
        const { orderId, status } = req.body;
        if (!orderId || !status) {
            return res.status(400).json({ success: false, message: 'Missing orderId or status' });
        }

        const data = fs.readFileSync(ordersFilePath, 'utf-8');
        let orders = JSON.parse(data || '[]');

        let found = false;
        orders = orders.map(order => {
            if (order.id === orderId || order._id === orderId || order.paymentId === orderId) {
                order.status = status;
                found = true;
            }
            return order;
        });

        if (!found) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        fs.writeFileSync(ordersFilePath, JSON.stringify(orders, null, 2), 'utf-8');
        res.json({ success: true, message: 'Status updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Page Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));