const mongoose = require('mongoose');
const logger = require('../utils/logger');

let isConnected = false;

const connectDB = async () => {
    const uri = process.env.MONGODB_URI;

    if (!uri || uri.trim() === '') {
        logger.info('MONGODB_URI not configured. Using Resilient Async Data Service.');
        return false;
    }

    try {
        mongoose.set('strictQuery', false);
        const conn = await mongoose.connect(uri, {
            serverSelectionTimeoutMS: 5000,
            socketTimeoutMS: 45000
        });
        isConnected = true;
        logger.info(`MongoDB Connected successfully: ${conn.connection.host}`);
        return true;
    } catch (err) {
        logger.warn(`MongoDB Connection failed: ${err.message}. Falling back to Resilient Async Data Service.`);
        isConnected = false;
        return false;
    }
};

const getDBStatus = () => isConnected;

module.exports = {
    connectDB,
    getDBStatus
};
