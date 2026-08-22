require('dotenv').config();
const mongoose = require('mongoose');
const { User } = require('../models');

const username = process.env.ADMIN_USERNAME || 'admin';
const password = process.env.ADMIN_PASSWORD;

if (!password || password.length < 8) {
    console.error('ADMIN_PASSWORD required (>= 8 chars).');
    process.exit(1);
}

(async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        const user = await User.findOne({ username });
        if (!user) {
            console.error(`No user with username "${username}".`);
            process.exit(1);
        }
        user.password = password;
        await user.save();
        console.log(`Password updated for ${user.username} (id=${user._id}).`);
        process.exit(0);
    } catch (err) {
        console.error('Reset failed:', err.message);
        process.exit(1);
    }
})();
