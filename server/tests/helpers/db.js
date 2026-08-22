/**
 * In-memory Mongo lifecycle for hermetic route tests.
 *
 * Requires: `mongodb-memory-server` (not currently in server/package.json —
 * see the note at the end of the smoke-test suite for the install command).
 */

require('./setup'); // ensure test env is planted before mongoose loads

const mongoose = require('mongoose');
let mongoServer = null;

async function connectDB() {
    if (mongoose.connection.readyState === 1) return;
    const { MongoMemoryServer } = require('mongodb-memory-server');
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);
}

async function disconnectDB() {
    if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.dropDatabase().catch(() => {});
        await mongoose.disconnect();
    }
    if (mongoServer) {
        await mongoServer.stop();
        mongoServer = null;
    }
}

async function clearDB() {
    const cols = mongoose.connection.collections;
    for (const key of Object.keys(cols)) {
        await cols[key].deleteMany({});
    }
}

module.exports = { connectDB, disconnectDB, clearDB };
