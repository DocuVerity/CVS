/**
 * Seed helpers — SetupState singleton + admin/dealer users + token minting.
 */

require('./setup');

const jwt = require('jsonwebtoken');

async function seedSetupComplete() {
    const SetupState = require('../../models/SetupState');
    // Upsert singleton to complete=true so bootstrap endpoints (/api/system/*)
    // return their post-setup response by default.
    await SetupState.findOneAndUpdate(
        { singletonKey: 'setup' },
        { singletonKey: 'setup', complete: true },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
}

async function setSetupOpen() {
    const SetupState = require('../../models/SetupState');
    await SetupState.findOneAndUpdate(
        { singletonKey: 'setup' },
        { singletonKey: 'setup', complete: false },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
}

async function seedUsers() {
    const { User } = require('../../models');
    // Fresh usernames per seed run — the User model's unique index would
    // otherwise clash on repeated seed() calls in the same DB.
    const admin = await User.create({
        username: 'admin_smoke_' + Date.now(),
        password: 'AdminSmokePass123!',
        role: 'admin'
    });
    const dealer = await User.create({
        username: 'dealer_smoke_' + Date.now(),
        password: 'DealerSmokePass123!',
        role: 'dealer',
        dealerCode: 'D-SMOKE-001'
    });
    return { admin, dealer };
}

function signAccessToken(user) {
    return jwt.sign(
        {
            _id: user._id.toString(),
            role: user.role,
            username: user.username,
            dealerCode: user.dealerCode || null
        },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_ACCESS_EXPIRES || '15m' }
    );
}

function signStaleRefreshToken(userId) {
    // Already expired at issue time — jwt.verify rejects with TokenExpiredError.
    return jwt.sign(
        { _id: userId.toString() },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: '-1s' }
    );
}

module.exports = {
    seedSetupComplete,
    setSetupOpen,
    seedUsers,
    signAccessToken,
    signStaleRefreshToken
};
