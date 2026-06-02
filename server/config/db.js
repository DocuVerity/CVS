const mongoose = require('mongoose');

const connectDB = async () => {
    if (!process.env.MONGO_URI) {
        console.warn('⚠️  MONGO_URI not set — server is in "needs configuration" mode. Connect via /admin/connection.');
        return;
    }
    try {
        const conn = await mongoose.connect(process.env.MONGO_URI);
        console.log(`MongoDB Connected: ${conn.connection.host}`);
    } catch (error) {
        console.error(`MongoDB connection failed: ${error.message}`);
        console.error('Server will continue running so /api/system/connect can fix it. Reconnect via /admin/connection.');
    }
};

module.exports = connectDB;
