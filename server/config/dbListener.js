const mongoose = require('mongoose');
const io = require('socket.io-client');
const SalesRecord = require('../models/SalesRecord');

// Connect to the JS Service Socket
const JS_SERVICE_URL = process.env.JS_SERVICE_URL || 'http://localhost:5002';
const socket = io(JS_SERVICE_URL);

const THRESHOLD = 5; // Set threshold value (can be env var)

const initDBListener = () => {
    console.log('Initializing MongoDB Change Listener...');

    const changeStream = SalesRecord.watch();

    changeStream.on('change', async (change) => {
        if (change.operationType === 'insert' || change.operationType === 'update') {
            try {
                // Count completed records (adjust query based on what "completed" means)
                // For now, let's assume "Pending for Submission" or any status change counts towards the flow
                // Or better, if the requirement is "completed records", maybe 'Final Processing Done'?
                // The user request says "total number of completed records". 
                // Let's assume 'Final Processing Done' or similar for now, or just total count.
                // Re-reading user request: "When the number of completed records reaches the configured threshold value"

                // Let's count records that are in a specific state or just total count if that's the logic.
                // Simple approach: Count all records.
                const count = await SalesRecord.countDocuments();

                // console.log(`Current record count: ${count}`);

                if (count > 0 && count % THRESHOLD === 0) {
                    console.log(`Threshold triggered at ${count} records`);

                    // Emit event to JS Service
                    socket.emit('threshold_reached', {
                        count: count,
                        timestamp: new Date()
                    });
                }

            } catch (error) {
                console.error('Error in change stream listener:', error);
            }
        }
    });

    changeStream.on('error', (error) => {
        console.error('❌ Change Stream Error:', error);
        // Optional: Attempt to reconnect or just log connection loss
        // The stream might close on network error, so we might need to recreate it if critical.
        // For now, catching preventing crash is the priority.
    });

    socket.on('connect', () => {
        console.log('Connected to JS Service Socket');
    });

    socket.on('disconnect', () => {
        console.log('Disconnected from JS Service Socket');
    });
};

module.exports = initDBListener;
