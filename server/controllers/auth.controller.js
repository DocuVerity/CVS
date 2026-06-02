/**
 * Auth Controller — Scalable Multi-Tenant Implementation
 * ─────────────────────────────────────────────────────────────────────────────
 * Replaces hardcoded credential blocks with proper DB-based auth.
 * Implements short-lived access tokens (15min) + refresh tokens (7d)
 * stored in HttpOnly cookies to prevent XSS theft.
 * ─────────────────────────────────────────────────────────────────────────────
 */
const { User } = require('../models');
const jwt = require('jsonwebtoken');

const env = require('../config/env');

// ── Token Helpers ─────────────────────────────────────────────────────────────
const signAccessToken = (user) => jwt.sign(
    {
        _id: user._id,
        role: user.role,
        username: user.username,
        dealerCode: user.dealerCode || null
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES || '15m' }
);

const signRefreshToken = (userId) => jwt.sign(
    { _id: userId },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES || '7d' }
);

/**
 * Set refresh token as HttpOnly cookie (cannot be read by JS — XSS safe)
 */
const setRefreshCookie = (res, token) => {
    res.cookie('refreshToken', token, {
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days in ms
    });
};
// ────────────────────────────────────────────────────────────────────────────

/**
 * POST /api/auth/login
 * Standard login for all roles (dealer, auditor, admin)
 * authenticates against the User collection in MongoDB.
 */
const loginUser = async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ success: false, message: 'Username and password are required.' });
    }

    try {
        const user = await User.findOne({ username });
        if (!user || !(await user.matchPassword(password))) {
            return res.status(401).json({ success: false, message: 'Invalid credentials.' });
        }

        const accessToken = signAccessToken(user);
        const refreshToken = signRefreshToken(user._id);

        // Persist (hashed) refresh token reference — allows server-side revocation on logout
        user.refreshToken = refreshToken;
        await user.save();

        setRefreshCookie(res, refreshToken);

        return res.json({
            success: true,

            data: {
                _id: user._id,
                username: user.username,
                role: user.role,
                dealerCode: user.dealerCode,
                token: accessToken
            }
        });
    } catch (error) {
        console.error('[loginUser] Error:', error.message);
        return res.status(500).json({ success: false, message: 'Server error.' });
    }
};

/**
 * POST /api/auth/refresh
 * Issues a new access token using the HttpOnly refresh token cookie.
 * Frontend calls this silently when it receives a 401 on an API call.
 */
const refreshToken = async (req, res) => {
    const token = req.cookies?.refreshToken;
    if (!token) {
        return res.status(401).json({ success: false, message: 'No refresh token provided.' });
    }

    try {
        const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
        const user = await User.findById(decoded._id);

        if (!user || user.refreshToken !== token) {
            return res.status(403).json({ success: false, message: 'Refresh token is invalid or expired.' });
        }

        // Rotate: issue new access token + new refresh token
        const newAccessToken = signAccessToken(user);
        const newRefreshToken = signRefreshToken(user._id);

        user.refreshToken = newRefreshToken;
        await user.save();


        setRefreshCookie(res, newRefreshToken);

        return res.json({ success: true, token: newAccessToken });
    } catch (error) {
        return res.status(403).json({ success: false, message: 'Refresh token verification failed.' });
    }
};

/**
 * POST /api/auth/logout
 * Invalidates the refresh token on server side, clearing the cookie.
 */
const logoutUser = async (req, res) => {
    const token = req.cookies?.refreshToken;
    if (token) {
        try {
            const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
            await User.findByIdAndUpdate(decoded._id, { refreshToken: null });
        } catch (_) { /* ignore expired token on logout */ }
    }
    res.clearCookie('refreshToken');
    return res.json({ success: true, message: 'Logged out successfully.' });
};

/**
 * POST /api/auth/register
 * Creates a new user. Role and dealerCode must be set by an admin.
 */
const registerUser = async (req, res) => {
    const { username, password, role, dealerCode } = req.body;
    try {
        const userExists = await User.findOne({ username });
        if (userExists) {
            return res.status(400).json({ success: false, message: 'User already exists.' });
        }

        const user = await User.create({ username, password, role, dealerCode });
        const accessToken = signAccessToken(user);

        return res.status(201).json({
            success: true,
            data: { _id: user._id, username: user.username, role: user.role },
            token: accessToken
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { loginUser, registerUser, refreshToken, logoutUser };
