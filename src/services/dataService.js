const fs = require('fs').promises;
const path = require('path');
const { getDBStatus } = require('../config/db');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Wishlist = require('../models/Wishlist');
const User = require('../models/User');
const ReturnRequest = require('../models/ReturnRequest');
const logger = require('../utils/logger');

const dataDir = path.join(__dirname, '..', '..', 'data');
const productsFile = path.join(dataDir, 'products.json');
const ordersFile = path.join(dataDir, 'orders.json');
const wishlistsFile = path.join(dataDir, 'wishlists.json');
const usersFile = path.join(dataDir, 'users.json');
const returnsFile = path.join(dataDir, 'returns.json');

// Helper to ensure files exist asynchronously
const ensureDataFiles = async () => {
    try {
        await fs.mkdir(dataDir, { recursive: true });
        try {
            await fs.access(productsFile);
        } catch {
            await fs.writeFile(productsFile, '[]', 'utf8');
        }
        try {
            await fs.access(ordersFile);
        } catch {
            await fs.writeFile(ordersFile, '[]', 'utf8');
        }
        try {
            await fs.access(wishlistsFile);
        } catch {
            await fs.writeFile(wishlistsFile, '[]', 'utf8');
        }
        try {
            await fs.access(usersFile);
        } catch {
            await fs.writeFile(usersFile, '[]', 'utf8');
        }
        try {
            await fs.access(returnsFile);
        } catch {
            await fs.writeFile(returnsFile, '[]', 'utf8');
        }
    } catch (err) {
        logger.error('Failed to ensure data files:', err);
    }
};

// Per-file Mutex Serialization Queue to eliminate concurrent read-modify-write race conditions
const fileQueues = new Map();

const serializeFileOp = (filePath, op) => {
    const currentQueue = fileQueues.get(filePath) || Promise.resolve();
    const nextOp = currentQueue.then(async () => {
        return await op();
    });
    fileQueues.set(filePath, nextOp.catch(() => {}));
    return nextOp;
};

// Async File Helpers (Non-blocking & Thread-safe via serialization)
const readJsonFile = async (filePath) => {
    return serializeFileOp(filePath, async () => {
        try {
            const content = await fs.readFile(filePath, 'utf8');
            if (!content || !content.trim()) return [];
            return JSON.parse(content);
        } catch (err) {
            if (err.name !== 'SyntaxError') {
                logger.error(`Error reading ${filePath}:`, err.message);
            }
            return [];
        }
    });
};

const writeJsonFile = async (filePath, data) => {
    return serializeFileOp(filePath, async () => {
        try {
            await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
            return true;
        } catch (err) {
            logger.error(`Error writing ${filePath}:`, err.message);
            throw err;
        }
    });
};

// Initialize file checks
ensureDataFiles();

const dataService = {
    // ================= PRODUCT METHODS =================
    async getProducts(filter = {}) {
        if (getDBStatus()) {
            const query = { isAvailable: { $ne: false } };
            if (filter.category && filter.category !== 'all') {
                query.category = filter.category.toLowerCase();
            }
            if (filter.search) {
                query.$or = [
                    { name: { $regex: filter.search, $options: 'i' } },
                    { description: { $regex: filter.search, $options: 'i' } }
                ];
            }
            return await Product.find(query).sort({ createdAt: -1 }).lean();
        }

        let products = await readJsonFile(productsFile);
        if (filter.category && filter.category !== 'all') {
            products = products.filter(p => p.category && p.category.toLowerCase() === filter.category.toLowerCase());
        }
        if (filter.search) {
            const s = filter.search.toLowerCase();
            products = products.filter(p => 
                (p.name && p.name.toLowerCase().includes(s)) ||
                (p.category && p.category.toLowerCase().includes(s)) ||
                (p.description && p.description.toLowerCase().includes(s))
            );
        }
        return products;
    },

    async getProductById(id) {
        if (getDBStatus()) {
            return await Product.findById(id).lean();
        }
        const products = await readJsonFile(productsFile);
        return products.find(p => p._id === id || p.id === id) || null;
    },

    async createProduct(productData) {
        if (getDBStatus()) {
            const newProd = new Product(productData);
            return await newProd.save();
        }

        const products = await readJsonFile(productsFile);
        const newProduct = {
            _id: 'PROD-' + Date.now(),
            ...productData,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };
        products.unshift(newProduct);
        await writeJsonFile(productsFile, products);
        return newProduct;
    },

    async updateProduct(id, updateData) {
        if (getDBStatus()) {
            return await Product.findByIdAndUpdate(id, updateData, { new: true }).lean();
        }

        const products = await readJsonFile(productsFile);
        const index = products.findIndex(p => p._id === id || p.id === id);
        if (index === -1) return null;

        products[index] = {
            ...products[index],
            ...updateData,
            updatedAt: new Date().toISOString()
        };
        await writeJsonFile(productsFile, products);
        return products[index];
    },

    async deleteProduct(id) {
        if (getDBStatus()) {
            return await Product.findByIdAndDelete(id);
        }

        let products = await readJsonFile(productsFile);
        const initialLen = products.length;
        products = products.filter(p => p._id !== id && p.id !== id);
        if (products.length === initialLen) return false;

        await writeJsonFile(productsFile, products);
        return true;
    },

    // ================= ORDER METHODS =================
    async getOrders() {
        if (getDBStatus()) {
            return await Order.find().sort({ createdAt: -1 }).lean();
        }
        return await readJsonFile(ordersFile);
    },

    async getOrderById(orderId) {
        if (!orderId) return null;
        const cleanId = orderId.toString().trim();
        const rawDigits = cleanId.replace(/\D/g, '');

        if (getDBStatus()) {
            return await Order.findOne({ 
                $or: [
                    { orderId: cleanId },
                    { orderId: { $regex: new RegExp(`^${cleanId}$`, 'i') } },
                    { paymentId: cleanId },
                    { razorpayOrderId: cleanId }
                ] 
            }).lean();
        }
        const orders = await readJsonFile(ordersFile);
        return orders.find(o => 
            (o.orderId && o.orderId.toLowerCase() === cleanId.toLowerCase()) || 
            (o.id && o.id.toLowerCase() === cleanId.toLowerCase()) || 
            (o.paymentId && o.paymentId.toLowerCase() === cleanId.toLowerCase()) || 
            (o.razorpayOrderId && o.razorpayOrderId.toLowerCase() === cleanId.toLowerCase()) ||
            (rawDigits && o.orderId && o.orderId.replace(/\D/g, '') === rawDigits)
        ) || null;
    },

    async createOrder(orderData) {
        const orderId = orderData.orderId || ('ORD-' + Date.now());
        const fullOrder = {
            orderId,
            ...orderData,
            orderStatus: orderData.orderStatus || 'Pending',
            status: orderData.status || orderData.orderStatus || 'Pending',
            paymentStatus: orderData.paymentStatus || 'Pending',
            utr: orderData.utr || '',
            transactionId: orderData.transactionId || orderData.paymentId || '',
            statusHistory: [{
                status: orderData.orderStatus || 'Pending',
                updatedAt: new Date().toISOString(),
                note: 'Order placed by customer'
            }],
            createdAt: new Date().toISOString()
        };

        if (getDBStatus()) {
            const orderDoc = new Order(fullOrder);
            return await orderDoc.save();
        }

        return await serializeFileOp(ordersFile, async () => {
            let orders = [];
            try {
                const content = await fs.readFile(ordersFile, 'utf8');
                orders = content && content.trim() ? JSON.parse(content) : [];
            } catch (e) {
                orders = [];
            }
            orders.unshift(fullOrder);
            await fs.writeFile(ordersFile, JSON.stringify(orders, null, 2), 'utf8');
            return fullOrder;
        });
    },

    async updateOrderStatus(orderId, newStatus = null, paymentStatus = null, note = '', paymentId = null, extraFields = {}) {
        const updateFields = { ...extraFields };
        if (newStatus) {
            updateFields.orderStatus = newStatus;
            updateFields.status = newStatus;
            if (newStatus === 'Delivered' && !updateFields.deliveredAt) {
                updateFields.deliveredAt = new Date().toISOString();
            }
        }
        if (paymentStatus) {
            updateFields.paymentStatus = paymentStatus;
        }
        if (paymentId) {
            updateFields.paymentId = paymentId;
            if (!updateFields.transactionId) {
                updateFields.transactionId = paymentId;
            }
        }

        if (getDBStatus()) {
            return await Order.findOneAndUpdate(
                { $or: [{ orderId }, { id: orderId }, { paymentId: orderId }, { razorpayOrderId: orderId }] },
                { 
                    $set: updateFields,
                    $push: { 
                        statusHistory: { 
                            status: newStatus || paymentStatus || 'Updated', 
                            updatedAt: new Date(), 
                            note: note || `Updated status` 
                        } 
                    }
                },
                { new: true }
            );
        }

        return await serializeFileOp(ordersFile, async () => {
            let orders = [];
            try {
                const content = await fs.readFile(ordersFile, 'utf8');
                orders = content && content.trim() ? JSON.parse(content) : [];
            } catch (e) {
                orders = [];
            }

            const index = orders.findIndex(o => 
                o.orderId === orderId || 
                o.id === orderId || 
                o.paymentId === orderId ||
                o.razorpayOrderId === orderId
            );

            if (index === -1) return null;

            if (newStatus) {
                orders[index].orderStatus = newStatus;
                orders[index].status = newStatus; // backwards-compatible field
            }
            if (paymentStatus) {
                orders[index].paymentStatus = paymentStatus;
            }
            if (paymentId) {
                orders[index].paymentId = paymentId;
                if (!orders[index].transactionId) {
                    orders[index].transactionId = paymentId;
                }
            }
            Object.assign(orders[index], updateFields);

            if (!orders[index].statusHistory) orders[index].statusHistory = [];
            orders[index].statusHistory.push({
                status: newStatus || paymentStatus || 'Updated',
                updatedAt: new Date().toISOString(),
                note: note || `Updated: ${newStatus ? 'Fulfillment: ' + newStatus : ''} ${paymentStatus ? 'Payment: ' + paymentStatus : ''}`
            });

            await fs.writeFile(ordersFile, JSON.stringify(orders, null, 2), 'utf8');
            return orders[index];
        });
    },

    async createReturnRequest(orderId, returnPayload) {
        if (getDBStatus()) {
            return await Order.findOneAndUpdate(
                { $or: [{ orderId }, { id: orderId }, { paymentId: orderId }, { razorpayOrderId: orderId }] },
                {
                    $set: { returnRequest: returnPayload },
                    $push: {
                        statusHistory: {
                            status: 'Return Requested',
                            updatedAt: new Date(),
                            note: `Customer submitted 7-day return request [${returnPayload.returnId}] - Reason: ${returnPayload.reason}`
                        }
                    }
                },
                { new: true }
            ).lean();
        }

        return await serializeFileOp(ordersFile, async () => {
            let orders = [];
            try {
                const content = await fs.readFile(ordersFile, 'utf8');
                orders = content && content.trim() ? JSON.parse(content) : [];
            } catch (e) {
                orders = [];
            }

            const index = orders.findIndex(o => 
                o.orderId === orderId || 
                o.id === orderId || 
                o.paymentId === orderId ||
                o.razorpayOrderId === orderId
            );

            if (index === -1) return null;

            orders[index].returnRequest = returnPayload;
            if (!orders[index].statusHistory) orders[index].statusHistory = [];
            orders[index].statusHistory.push({
                status: 'Return Requested',
                updatedAt: new Date().toISOString(),
                note: `Customer submitted 7-day return request [${returnPayload.returnId}] - Reason: ${returnPayload.reason}`
            });

            await fs.writeFile(ordersFile, JSON.stringify(orders, null, 2), 'utf8');
            return orders[index];
        });
    },

    // ================= WISHLIST METHODS =================
    async getWishlist(userId) {
        if (!userId) return [];
        const cleanUserId = userId.toString().trim();

        if (getDBStatus()) {
            const wl = await Wishlist.findOne({ userId: cleanUserId }).populate('products').lean();
            return wl && wl.products ? wl.products : [];
        }

        const wishlists = await readJsonFile(wishlistsFile);
        const userWl = wishlists.find(w => w.userId === cleanUserId);
        if (!userWl || !Array.isArray(userWl.products) || userWl.products.length === 0) {
            return [];
        }

        const allProducts = await this.getProducts();
        return userWl.products
            .map(pId => allProducts.find(p => (p._id?.toString() === pId.toString() || p.id === pId.toString())))
            .filter(Boolean);
    },

    async toggleWishlist(userId, productId) {
        if (!userId || !productId) {
            throw new Error('User ID and Product ID are required');
        }
        const cleanUserId = userId.toString().trim();
        const prodIdStr = productId.toString().trim();

        if (getDBStatus()) {
            let wl = await Wishlist.findOne({ userId: cleanUserId });
            if (!wl) {
                wl = new Wishlist({ userId: cleanUserId, products: [] });
            }

            const existsIdx = wl.products.findIndex(p => p.toString() === prodIdStr);
            let isWishlisted = false;
            if (existsIdx > -1) {
                wl.products.splice(existsIdx, 1);
                isWishlisted = false;
            } else {
                wl.products.push(productId);
                isWishlisted = true;
            }

            await wl.save();
            const populated = await Wishlist.findById(wl._id).populate('products').lean();
            return {
                isWishlisted,
                count: populated.products ? populated.products.length : 0,
                products: populated.products || []
            };
        }

        const wishlists = await readJsonFile(wishlistsFile);
        let userWl = wishlists.find(w => w.userId === cleanUserId);
        if (!userWl) {
            userWl = { userId: cleanUserId, products: [] };
            wishlists.push(userWl);
        }

        const existsIdx = userWl.products.findIndex(p => p.toString() === prodIdStr);
        let isWishlisted = false;
        if (existsIdx > -1) {
            userWl.products.splice(existsIdx, 1);
            isWishlisted = false;
        } else {
            userWl.products.push(prodIdStr);
            isWishlisted = true;
        }

        await writeJsonFile(wishlistsFile, wishlists);
        const allProducts = await this.getProducts();
        const fullProducts = userWl.products
            .map(pId => allProducts.find(p => (p._id?.toString() === pId.toString() || p.id === pId.toString())))
            .filter(Boolean);

        return {
            isWishlisted,
            count: fullProducts.length,
            products: fullProducts
        };
    },

    async removeFromWishlist(userId, productId) {
        if (!userId || !productId) {
            throw new Error('User ID and Product ID are required');
        }
        const cleanUserId = userId.toString().trim();
        const prodIdStr = productId.toString().trim();

        if (getDBStatus()) {
            const wl = await Wishlist.findOne({ userId: cleanUserId });
            if (wl) {
                wl.products = wl.products.filter(p => p.toString() !== prodIdStr);
                await wl.save();
                const populated = await Wishlist.findById(wl._id).populate('products').lean();
                return {
                    count: populated.products ? populated.products.length : 0,
                    products: populated.products || []
                };
            }
            return { count: 0, products: [] };
        }

        const wishlists = await readJsonFile(wishlistsFile);
        const userWl = wishlists.find(w => w.userId === cleanUserId);
        if (userWl && Array.isArray(userWl.products)) {
            userWl.products = userWl.products.filter(p => p.toString() !== prodIdStr);
            await writeJsonFile(wishlistsFile, wishlists);
            const allProducts = await this.getProducts();
            const fullProducts = userWl.products
                .map(pId => allProducts.find(p => (p._id?.toString() === pId.toString() || p.id === pId.toString())))
                .filter(Boolean);
            return {
                count: fullProducts.length,
                products: fullProducts
            };
        }

        return { count: 0, products: [] };
    },

    // ================= USER & ADDRESS METHODS =================
    async getUserById(id) {
        if (!id) return null;
        const idStr = id.toString();
        if (getDBStatus()) {
            try {
                return await User.findById(idStr).lean();
            } catch {
                return await User.findOne({ id: idStr }).lean();
            }
        }
        const users = await readJsonFile(usersFile);
        return users.find(u => (u._id?.toString() === idStr || u.id?.toString() === idStr)) || null;
    },

    async getUserByEmail(email) {
        if (!email) return null;
        const cleanEmail = email.toString().toLowerCase().trim();
        if (getDBStatus()) {
            return await User.findOne({ email: cleanEmail });
        }
        const users = await readJsonFile(usersFile);
        return users.find(u => u.email?.toLowerCase().trim() === cleanEmail) || null;
    },

    async getUserByPhone(phone) {
        if (!phone) return null;
        const rawDigits = phone.toString().replace(/[^0-9]/g, '');
        const last10 = rawDigits.slice(-10);
        if (!last10) return null;

        if (getDBStatus()) {
            return await User.findOne({
                $or: [
                    { phone: last10 },
                    { phone: '+91' + last10 },
                    { phone: '+91 ' + last10 },
                    { phone: phone.toString().trim() }
                ]
            });
        }

        const users = await readJsonFile(usersFile);
        return users.find(u => {
            const uPhoneDigits = (u.phone || '').toString().replace(/[^0-9]/g, '');
            return uPhoneDigits.slice(-10) === last10 || (u.phone && u.phone.trim() === phone.toString().trim());
        }) || null;
    },

    async createUser(userData) {
        const cleanPhone = (userData.phone || '').toString().trim();
        const rawDigits = cleanPhone.replace(/[^0-9]/g, '').slice(-10);
        const cleanEmail = userData.email 
            ? userData.email.toString().toLowerCase().trim() 
            : (rawDigits ? `${rawDigits}@customer.brandclothes.com` : `user_${Date.now()}@customer.brandclothes.com`);

        const payload = {
            name: (userData.name || 'Valued Customer').trim(),
            email: cleanEmail,
            password: userData.password || '',
            phone: rawDigits || cleanPhone,
            membership: userData.membership || 'VIP Platinum',
            avatar: userData.avatar || '',
            addresses: Array.isArray(userData.addresses) ? userData.addresses : [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        if (getDBStatus()) {
            const newUser = new User(payload);
            await newUser.save();
            return newUser.toObject();
        }

        const users = await readJsonFile(usersFile);
        const existing = users.find(u => {
            const uPhoneDigits = (u.phone || '').toString().replace(/[^0-9]/g, '').slice(-10);
            return (rawDigits && uPhoneDigits === rawDigits) || (cleanEmail && u.email?.toLowerCase().trim() === cleanEmail);
        });
        if (existing) {
            throw new Error('User already exists with this phone number or email');
        }

        const id = 'USR-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
        payload._id = id;
        payload.id = id;
        users.push(payload);
        await writeJsonFile(usersFile, users);
        return payload;
    },

    async updateUser(id, updateData) {
        if (!id) throw new Error('User ID is required');
        const idStr = id.toString();

        if (getDBStatus()) {
            const updated = await User.findByIdAndUpdate(
                idStr,
                { $set: { ...updateData, updatedAt: new Date() } },
                { new: true }
            ).lean();
            if (updated) return updated;
            return await User.findOneAndUpdate(
                { id: idStr },
                { $set: { ...updateData, updatedAt: new Date() } },
                { new: true }
            ).lean();
        }

        const users = await readJsonFile(usersFile);
        const idx = users.findIndex(u => (u._id?.toString() === idStr || u.id?.toString() === idStr));
        if (idx === -1) {
            throw new Error('User not found');
        }

        users[idx] = {
            ...users[idx],
            ...updateData,
            updatedAt: new Date().toISOString()
        };
        await writeJsonFile(usersFile, users);
        return users[idx];
    },

    async addAddress(userId, addressData) {
        if (!userId) throw new Error('User ID is required');
        const idStr = userId.toString();
        const newAddress = {
            id: 'ADDR-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
            fullName: addressData.fullName.trim(),
            street: addressData.street.trim(),
            city: addressData.city.trim(),
            state: addressData.state.trim(),
            pincode: addressData.pincode.trim(),
            phone: addressData.phone.trim(),
            isDefault: Boolean(addressData.isDefault)
        };

        if (getDBStatus()) {
            const user = await User.findById(idStr) || await User.findOne({ id: idStr });
            if (!user) throw new Error('User not found');
            if (newAddress.isDefault || user.addresses.length === 0) {
                user.addresses.forEach(a => { a.isDefault = false; });
                newAddress.isDefault = true;
            }
            user.addresses.push(newAddress);
            await user.save();
            return user.addresses;
        }

        const users = await readJsonFile(usersFile);
        const user = users.find(u => (u._id?.toString() === idStr || u.id?.toString() === idStr));
        if (!user) throw new Error('User not found');
        if (!Array.isArray(user.addresses)) user.addresses = [];

        if (newAddress.isDefault || user.addresses.length === 0) {
            user.addresses.forEach(a => { a.isDefault = false; });
            newAddress.isDefault = true;
        }
        user.addresses.push(newAddress);
        user.updatedAt = new Date().toISOString();
        await writeJsonFile(usersFile, users);
        return user.addresses;
    },

    async updateAddress(userId, addressId, addressData) {
        if (!userId || !addressId) throw new Error('User ID and Address ID are required');
        const idStr = userId.toString();
        const addrIdStr = addressId.toString();

        if (getDBStatus()) {
            const user = await User.findById(idStr) || await User.findOne({ id: idStr });
            if (!user) throw new Error('User not found');
            const addrIndex = user.addresses.findIndex(a => a.id === addrIdStr);
            if (addrIndex === -1) throw new Error('Address not found');

            if (addressData.isDefault) {
                user.addresses.forEach(a => { a.isDefault = false; });
            }

            user.addresses[addrIndex] = {
                ...user.addresses[addrIndex].toObject(),
                fullName: addressData.fullName ? addressData.fullName.trim() : user.addresses[addrIndex].fullName,
                street: addressData.street ? addressData.street.trim() : user.addresses[addrIndex].street,
                city: addressData.city ? addressData.city.trim() : user.addresses[addrIndex].city,
                state: addressData.state ? addressData.state.trim() : user.addresses[addrIndex].state,
                pincode: addressData.pincode ? addressData.pincode.trim() : user.addresses[addrIndex].pincode,
                phone: addressData.phone ? addressData.phone.trim() : user.addresses[addrIndex].phone,
                isDefault: addressData.isDefault !== undefined ? Boolean(addressData.isDefault) : user.addresses[addrIndex].isDefault
            };

            await user.save();
            return user.addresses;
        }

        const users = await readJsonFile(usersFile);
        const user = users.find(u => (u._id?.toString() === idStr || u.id?.toString() === idStr));
        if (!user) throw new Error('User not found');
        if (!Array.isArray(user.addresses)) user.addresses = [];

        const addrIndex = user.addresses.findIndex(a => a.id === addrIdStr);
        if (addrIndex === -1) throw new Error('Address not found');

        if (addressData.isDefault) {
            user.addresses.forEach(a => { a.isDefault = false; });
        }

        user.addresses[addrIndex] = {
            ...user.addresses[addrIndex],
            fullName: addressData.fullName ? addressData.fullName.trim() : user.addresses[addrIndex].fullName,
            street: addressData.street ? addressData.street.trim() : user.addresses[addrIndex].street,
            city: addressData.city ? addressData.city.trim() : user.addresses[addrIndex].city,
            state: addressData.state ? addressData.state.trim() : user.addresses[addrIndex].state,
            pincode: addressData.pincode ? addressData.pincode.trim() : user.addresses[addrIndex].pincode,
            phone: addressData.phone ? addressData.phone.trim() : user.addresses[addrIndex].phone,
            isDefault: addressData.isDefault !== undefined ? Boolean(addressData.isDefault) : user.addresses[addrIndex].isDefault
        };

        user.updatedAt = new Date().toISOString();
        await writeJsonFile(usersFile, users);
        return user.addresses;
    },

    async deleteAddress(userId, addressId) {
        if (!userId || !addressId) throw new Error('User ID and Address ID are required');
        const idStr = userId.toString();
        const addrIdStr = addressId.toString();

        if (getDBStatus()) {
            const user = await User.findById(idStr) || await User.findOne({ id: idStr });
            if (!user) throw new Error('User not found');
            const wasDefault = user.addresses.some(a => a.id === addrIdStr && a.isDefault);
            user.addresses = user.addresses.filter(a => a.id !== addrIdStr);
            if (wasDefault && user.addresses.length > 0) {
                user.addresses[0].isDefault = true;
            }
            await user.save();
            return user.addresses;
        }

        const users = await readJsonFile(usersFile);
        const user = users.find(u => (u._id?.toString() === idStr || u.id?.toString() === idStr));
        if (!user) throw new Error('User not found');
        if (!Array.isArray(user.addresses)) user.addresses = [];

        const wasDefault = user.addresses.some(a => a.id === addrIdStr && a.isDefault);
        user.addresses = user.addresses.filter(a => a.id !== addrIdStr);
        if (wasDefault && user.addresses.length > 0) {
            user.addresses[0].isDefault = true;
        }

        user.updatedAt = new Date().toISOString();
        await writeJsonFile(usersFile, users);
        return user.addresses;
    },

    async setDefaultAddress(userId, addressId) {
        if (!userId || !addressId) throw new Error('User ID and Address ID are required');
        const idStr = userId.toString();
        const addrIdStr = addressId.toString();

        if (getDBStatus()) {
            const user = await User.findById(idStr) || await User.findOne({ id: idStr });
            if (!user) throw new Error('User not found');
            let found = false;
            user.addresses.forEach(a => {
                if (a.id === addrIdStr) {
                    a.isDefault = true;
                    found = true;
                } else {
                    a.isDefault = false;
                }
            });
            if (!found) throw new Error('Address not found');
            await user.save();
            return user.addresses;
        }

        const users = await readJsonFile(usersFile);
        const user = users.find(u => (u._id?.toString() === idStr || u.id?.toString() === idStr));
        if (!user) throw new Error('User not found');
        if (!Array.isArray(user.addresses)) user.addresses = [];

        let found = false;
        user.addresses.forEach(a => {
            if (a.id === addrIdStr) {
                a.isDefault = true;
                found = true;
            } else {
                a.isDefault = false;
            }
        });
        if (!found) throw new Error('Address not found');

        user.updatedAt = new Date().toISOString();
        await writeJsonFile(usersFile, users);
        return user.addresses;
    },

    async getUserOrders(userEmail = '', userPhone = '', userId = '') {
        const allOrders = await this.getOrders();
        const cleanEmail = (userEmail || '').toLowerCase().trim();
        const cleanPhone = (userPhone || '').trim();
        const cleanUserId = (userId || '').toString().trim();

        return allOrders.filter(order => {
            const c = order.customer || {};
            const matchesEmail = cleanEmail && c.email && c.email.toLowerCase().trim() === cleanEmail;
            const matchesPhone = cleanPhone && c.phone && c.phone.trim() === cleanPhone;
            const matchesUser = cleanUserId && (order.userId === cleanUserId || c.userId === cleanUserId);
            return Boolean(matchesEmail || matchesPhone || matchesUser);
        }).sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0));
    },

    // ================= RETURN REQUEST METHODS =================
    async createReturn(returnData) {
        const returnId = returnData.returnId || ('RET-' + Date.now());
        const fullReturn = {
            returnId,
            orderId: returnData.orderId,
            customerId: returnData.customerId || '',
            customer: returnData.customer || {},
            items: returnData.items || [],
            returnReason: returnData.returnReason || returnData.reason || 'Other',
            customerComments: returnData.customerComments || returnData.comments || '',
            proofImages: returnData.proofImages || (returnData.proofImage ? [returnData.proofImage] : []),
            status: returnData.status || 'Return Requested',
            deliveryDate: returnData.deliveryDate || null,
            approvalDetails: returnData.approvalDetails || { approvedBy: '', approvedAt: null, note: '' },
            rejectionDetails: returnData.rejectionDetails || { rejectedBy: '', rejectedAt: null, reason: '' },
            logisticsDetails: returnData.logisticsDetails || { courierPartner: '', trackingNumber: '' },
            refund: returnData.refund || {
                amount: returnData.refundAmount || 0,
                currency: 'INR',
                method: returnData.refundMethod || 'Razorpay',
                paymentId: returnData.paymentId || '',
                providerRefundId: '',
                status: 'None',
                failureReason: '',
                idempotencyKey: ''
            },
            originalPayment: returnData.originalPayment || {},
            statusHistory: [{
                status: returnData.status || 'Return Requested',
                updatedAt: new Date().toISOString(),
                updatedBy: returnData.updatedBy || 'Customer',
                note: returnData.note || `Customer submitted return request [${returnId}]`
            }],
            notificationHistory: returnData.notificationHistory || [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        // 1. Persist Return Request
        let savedReturn = null;
        if (getDBStatus()) {
            const returnDoc = new ReturnRequest(fullReturn);
            savedReturn = (await returnDoc.save()).toObject();
        } else {
            savedReturn = await serializeFileOp(returnsFile, async () => {
                let returns = [];
                try {
                    const content = await fs.readFile(returnsFile, 'utf8');
                    returns = content && content.trim() ? JSON.parse(content) : [];
                } catch (e) {
                    returns = [];
                }
                returns.unshift(fullReturn);
                await fs.writeFile(returnsFile, JSON.stringify(returns, null, 2), 'utf8');
                return fullReturn;
            });
        }

        // 2. Synchronize with Order record
        try {
            await this.updateOrderStatus(
                returnData.orderId,
                'Return Requested',
                null,
                `Customer submitted 7-day return request [${returnId}] - Reason: ${fullReturn.returnReason}`,
                null,
                {
                    returnRequest: {
                        returnId,
                        status: fullReturn.status,
                        reason: fullReturn.returnReason,
                        customerPhone: fullReturn.customer.phone || '',
                        customerName: fullReturn.customer.name || '',
                        comments: fullReturn.customerComments,
                        requestedAt: fullReturn.createdAt,
                        deliveryDate: fullReturn.deliveryDate,
                        items: fullReturn.items
                    }
                }
            );
        } catch (syncErr) {
            logger.warn(`Failed to sync return with order ${returnData.orderId}:`, syncErr.message);
        }

        return savedReturn;
    },

    async getReturns(filter = {}) {
        if (getDBStatus()) {
            const query = {};
            if (filter.status && filter.status !== 'all') {
                query.status = filter.status;
            }
            if (filter.orderId) {
                query.orderId = filter.orderId;
            }
            if (filter.search) {
                const s = filter.search.trim();
                query.$or = [
                    { returnId: { $regex: s, $options: 'i' } },
                    { orderId: { $regex: s, $options: 'i' } },
                    { 'customer.name': { $regex: s, $options: 'i' } },
                    { 'customer.phone': { $regex: s, $options: 'i' } }
                ];
            }
            return await ReturnRequest.find(query).sort({ createdAt: -1 }).lean();
        }

        const returns = await readJsonFile(returnsFile);
        return returns.filter(r => {
            if (filter.status && filter.status !== 'all') {
                if ((r.status || '').toLowerCase() !== filter.status.toLowerCase()) return false;
            }
            if (filter.orderId && r.orderId !== filter.orderId) return false;
            if (filter.search) {
                const s = filter.search.toLowerCase().trim();
                const matchesRetId = (r.returnId || '').toLowerCase().includes(s);
                const matchesOrdId = (r.orderId || '').toLowerCase().includes(s);
                const matchesName = (r.customer?.name || '').toLowerCase().includes(s);
                const matchesPhone = (r.customer?.phone || '').includes(s);
                if (!matchesRetId && !matchesOrdId && !matchesName && !matchesPhone) return false;
            }
            return true;
        }).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    },

    async getReturnById(returnId) {
        if (!returnId) return null;
        const cleanId = returnId.toString().trim();

        if (getDBStatus()) {
            return await ReturnRequest.findOne({
                $or: [{ returnId: cleanId }, { _id: cleanId }]
            }).lean();
        }

        const returns = await readJsonFile(returnsFile);
        return returns.find(r => r.returnId === cleanId || r.id === cleanId || r._id === cleanId) || null;
    },

    async getReturnsByOrderId(orderId) {
        if (!orderId) return [];
        const cleanOrdId = orderId.toString().trim();
        const rawDigits = cleanOrdId.replace(/\D/g, '');

        if (getDBStatus()) {
            return await ReturnRequest.find({
                $or: [
                    { orderId: cleanOrdId },
                    { orderId: { $regex: new RegExp(`^${cleanOrdId}$`, 'i') } }
                ]
            }).sort({ createdAt: -1 }).lean();
        }

        const returns = await readJsonFile(returnsFile);
        return returns.filter(r => 
            (r.orderId && r.orderId.toLowerCase() === cleanOrdId.toLowerCase()) ||
            (rawDigits && r.orderId && r.orderId.replace(/\D/g, '') === rawDigits)
        ).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    },

    async getReturnsByCustomer(userPhone = '', userEmail = '', userId = '') {
        const cleanPhone = (userPhone || '').replace(/\D/g, '').slice(-10);
        const cleanEmail = (userEmail || '').toLowerCase().trim();
        const cleanUserId = (userId || '').toString().trim();

        const allReturns = await this.getReturns();
        return allReturns.filter(r => {
            const c = r.customer || {};
            const rPhone = (c.phone || '').replace(/\D/g, '').slice(-10);
            const matchesPhone = cleanPhone && rPhone === cleanPhone;
            const matchesEmail = cleanEmail && c.email && c.email.toLowerCase().trim() === cleanEmail;
            const matchesUser = cleanUserId && r.customerId === cleanUserId;
            return Boolean(matchesPhone || matchesEmail || matchesUser);
        }).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    },

    async updateReturn(returnId, updates = {}, historyNote = '', updatedBy = 'Admin') {
        const cleanId = returnId.toString().trim();
        const now = new Date().toISOString();

        const historyEntry = {
            status: updates.status || 'Updated',
            updatedAt: now,
            updatedBy,
            note: historyNote || `Updated return ${updates.status || ''}`
        };

        let updatedDoc = null;

        if (getDBStatus()) {
            const mongoUpdates = {
                $set: { ...updates, updatedAt: new Date() },
                $push: { statusHistory: historyEntry }
            };
            updatedDoc = await ReturnRequest.findOneAndUpdate(
                { $or: [{ returnId: cleanId }, { _id: cleanId }] },
                mongoUpdates,
                { new: true }
            ).lean();
        } else {
            updatedDoc = await serializeFileOp(returnsFile, async () => {
                let returns = [];
                try {
                    const content = await fs.readFile(returnsFile, 'utf8');
                    returns = content && content.trim() ? JSON.parse(content) : [];
                } catch (e) {
                    returns = [];
                }

                const index = returns.findIndex(r => r.returnId === cleanId || r.id === cleanId || r._id === cleanId);
                if (index === -1) return null;

                Object.assign(returns[index], updates, { updatedAt: now });
                if (!returns[index].statusHistory) returns[index].statusHistory = [];
                returns[index].statusHistory.push(historyEntry);

                await fs.writeFile(returnsFile, JSON.stringify(returns, null, 2), 'utf8');
                return returns[index];
            });
        }

        // Synchronize with Order
        if (updatedDoc && updatedDoc.orderId) {
            try {
                const orderSyncUpdates = {
                    'returnRequest.status': updatedDoc.status
                };
                if (updatedDoc.approvalDetails?.approvedAt) {
                    orderSyncUpdates['returnRequest.approvedAt'] = updatedDoc.approvalDetails.approvedAt;
                }
                if (updatedDoc.rejectionDetails?.reason) {
                    orderSyncUpdates['returnRequest.rejectionReason'] = updatedDoc.rejectionDetails.reason;
                }
                if (updatedDoc.refund?.status) {
                    orderSyncUpdates['returnRequest.refundStatus'] = updatedDoc.refund.status;
                }

                await this.updateOrderStatus(
                    updatedDoc.orderId,
                    null,
                    null,
                    `Return #${cleanId} status updated to: ${updatedDoc.status}${historyNote ? ' (' + historyNote + ')' : ''}`,
                    null,
                    orderSyncUpdates
                );
            } catch (err) {
                logger.warn(`Failed to sync return update with order ${updatedDoc.orderId}:`, err.message);
            }
        }

        return updatedDoc;
    },

    async recordRefund(returnId, refundDetails) {
        const cleanId = returnId.toString().trim();
        const now = new Date().toISOString();

        const updates = {
            status: refundDetails.status === 'Completed' ? 'Refund Completed' : 'Refund Processing',
            refund: {
                amount: refundDetails.amount,
                currency: refundDetails.currency || 'INR',
                method: refundDetails.provider || 'Razorpay',
                paymentId: refundDetails.paymentId || '',
                providerRefundId: refundDetails.providerRefundId || '',
                status: refundDetails.status || 'Completed',
                processedAt: refundDetails.processedAt || now,
                failureReason: refundDetails.failureReason || '',
                idempotencyKey: refundDetails.idempotencyKey || '',
                processedBy: refundDetails.processedBy || 'Admin'
            }
        };

        const note = `Refund of ₹${refundDetails.amount} ${refundDetails.status} [Ref: ${refundDetails.providerRefundId || 'N/A'}]`;
        const updatedReturn = await this.updateReturn(cleanId, updates, note, refundDetails.processedBy || 'Admin');

        // Update Order payment status and cumulative refunded amount
        if (updatedReturn && updatedReturn.orderId) {
            try {
                const order = await this.getOrderById(updatedReturn.orderId);
                if (order) {
                    const previousRefunded = Number(order.refundedAmount || 0);
                    const newTotalRefunded = previousRefunded + Number(refundDetails.amount || 0);
                    const totalOrderAmt = Number(order.amount || 0);

                    const newPaymentStatus = newTotalRefunded >= totalOrderAmt ? 'Refunded' : 'Partially Refunded';

                    await this.updateOrderStatus(
                        updatedReturn.orderId,
                        null,
                        newPaymentStatus,
                        note,
                        null,
                        {
                            refundedAmount: newTotalRefunded,
                            lastRefundDate: now,
                            lastRefundRef: refundDetails.providerRefundId || ''
                        }
                    );
                }
            } catch (orderRefundErr) {
                logger.error(`Error updating order refund balance for ${updatedReturn.orderId}:`, orderRefundErr);
            }
        }

        return updatedReturn;
    },

    async recordNotification(returnId, notificationData) {
        const cleanId = returnId.toString().trim();

        if (getDBStatus()) {
            return await ReturnRequest.findOneAndUpdate(
                { $or: [{ returnId: cleanId }, { _id: cleanId }] },
                { $push: { notificationHistory: notificationData } },
                { new: true }
            ).lean();
        }

        return await serializeFileOp(returnsFile, async () => {
            let returns = [];
            try {
                const content = await fs.readFile(returnsFile, 'utf8');
                returns = content && content.trim() ? JSON.parse(content) : [];
            } catch (e) {
                returns = [];
            }

            const index = returns.findIndex(r => r.returnId === cleanId || r.id === cleanId || r._id === cleanId);
            if (index === -1) return null;

            if (!returns[index].notificationHistory) returns[index].notificationHistory = [];
            returns[index].notificationHistory.push(notificationData);

            await fs.writeFile(returnsFile, JSON.stringify(returns, null, 2), 'utf8');
            return returns[index];
        });
    },

    async getReturnStats() {
        const allReturns = await this.getReturns();

        let total = allReturns.length;
        let pending = 0;
        let approved = 0;
        let rejected = 0;
        let processing = 0;
        let completed = 0;
        let totalRefundedAmount = 0;

        for (const r of allReturns) {
            const st = (r.status || '').toLowerCase();
            if (st === 'return requested' || st === 'under review') {
                pending++;
            } else if (st === 'approved' || st === 'return pickup pending' || st === 'item received') {
                approved++;
            } else if (st === 'rejected' || st === 'return cancelled') {
                rejected++;
            } else if (st === 'refund processing') {
                processing++;
            } else if (st === 'refund completed') {
                completed++;
            }

            if (r.refund && r.refund.status === 'Completed') {
                totalRefundedAmount += Number(r.refund.amount || 0);
            }
        }

        return {
            total,
            pending,
            approved,
            rejected,
            processing,
            completed,
            totalRefundedAmount: Math.round(totalRefundedAmount * 100) / 100
        };
    }
};

module.exports = dataService;
