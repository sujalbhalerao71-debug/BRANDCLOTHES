const logger = require('../utils/logger');

// Store map of orderId -> Set of response objects
const orderClients = new Map();
const adminClients = new Set();

const sseService = {
    /**
     * Subscribe a client HTTP response to real-time payment events for a specific orderId
     * @param {string} orderId 
     * @param {Object} res - Express response object
     */
    subscribe(orderId, res) {
        if (!orderId || !res) return;
        const key = orderId.trim();

        if (!orderClients.has(key)) {
            orderClients.set(key, new Set());
        }

        const clients = orderClients.get(key);
        clients.add(res);

        // Keep connection alive with initial handshake
        res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no'
        });

        res.write(`data: ${JSON.stringify({ type: 'connected', orderId: key, timestamp: new Date().toISOString() })}\n\n`);

        // Send keepalive heartbeat every 20s
        const heartbeat = setInterval(() => {
            try {
                res.write(': keepalive\n\n');
            } catch (e) {
                clearInterval(heartbeat);
            }
        }, 20000);

        // Cleanup on connection close
        res.on('close', () => {
            clearInterval(heartbeat);
            this.unsubscribe(key, res);
        });

        logger.info(`[SSE] Client connected for payment notifications on order #${key} (Total listeners: ${clients.size})`);
    },

    /**
     * Unsubscribe client on disconnect
     */
    unsubscribe(orderId, res) {
        const key = (orderId || '').trim();
        if (orderClients.has(key)) {
            const clients = orderClients.get(key);
            clients.delete(res);
            if (clients.size === 0) {
                orderClients.delete(key);
            }
        }
    },

    /**
     * Broadcast Payment Completed event in real-time to all connected subscribers
     * @param {string} orderId 
     * @param {Object} paymentData 
     */
    notifyPaymentCompleted(orderId, paymentData = {}) {
        if (!orderId) return;
        const key = orderId.trim();

        if (orderClients.has(key)) {
            const clients = orderClients.get(key);
            const payload = JSON.stringify({
                type: 'payment_completed',
                orderId: key,
                verified: true,
                paymentStatus: 'Completed',
                status: 'Verified',
                paymentId: paymentData.paymentId || '',
                timestamp: new Date().toISOString(),
                ...paymentData
            });

            logger.info(`[SSE] Broadcasting payment_completed for order #${key} to ${clients.size} clients`);

            for (const clientRes of clients) {
                try {
                    clientRes.write(`data: ${payload}\n\n`);
                } catch (err) {
                    logger.warn(`[SSE] Error broadcasting to client for ${key}:`, err.message);
                }
            }
        }
    },

    /**
     * Subscribe Admin Dashboard to real-time internal event alerts
     * @param {Object} res - Express response object
     */
    subscribeAdmin(res) {
        if (!res) return;
        adminClients.add(res);

        res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no'
        });

        res.write(`data: ${JSON.stringify({ type: 'admin_connected', role: 'admin', timestamp: new Date().toISOString() })}\n\n`);

        const heartbeat = setInterval(() => {
            try {
                res.write(': keepalive\n\n');
            } catch (e) {
                clearInterval(heartbeat);
            }
        }, 20000);

        res.on('close', () => {
            clearInterval(heartbeat);
            adminClients.delete(res);
            logger.info(`[SSE] Admin client disconnected (Remaining listeners: ${adminClients.size})`);
        });

        logger.info(`[SSE] Admin client connected for real-time alert broadcasts (Total listeners: ${adminClients.size})`);
    },

    /**
     * Broadcast Admin Alert in real-time to all connected Admin Panels
     * @param {Object} alertData 
     */
    notifyAdminAlert(alertData = {}) {
        if (!alertData) return;
        const payload = JSON.stringify({
            type: 'admin_alert',
            alert: alertData,
            timestamp: new Date().toISOString()
        });

        logger.info(`[SSE] Broadcasting dual alert to ${adminClients.size} Admin Panel listener(s): "${alertData.title || alertData.headline || 'System Alert'}"`);

        for (const clientRes of adminClients) {
            try {
                clientRes.write(`data: ${payload}\n\n`);
            } catch (err) {
                logger.warn('[SSE] Error broadcasting admin alert:', err.message);
            }
        }
    }
};

module.exports = sseService;
