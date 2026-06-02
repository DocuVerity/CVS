/**
 * Seed the single admin user for a fresh deployment.
 * Idempotent — running twice does not create a duplicate.
 *
 * Usage:
 *   ADMIN_USERNAME=admin ADMIN_PASSWORD=<strong> npm run seed
 */
require('dotenv').config();

const mongoose = require('mongoose');
const { User } = require('../models');

const username = process.env.ADMIN_USERNAME || 'admin';
const password = process.env.ADMIN_PASSWORD;

if (!password) {
    console.error('ADMIN_PASSWORD env var is required (use a strong password).');
    process.exit(1);
}
if (password.length < 8) {
    console.error('ADMIN_PASSWORD must be at least 8 characters.');
    process.exit(1);
}

(async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        const existing = await User.findOne({ username });
        if (existing) {
            console.log(`Admin "${username}" already exists. Skipping.`);
            process.exit(0);
        }
        const admin = await User.create({ username, password, role: 'admin' });
        console.log(`Admin created: ${admin.username} (id=${admin._id})`);
        process.exit(0);
    } catch (error) {
        console.error('Seed failed:', error.message);
        process.exit(1);
    }
})();
