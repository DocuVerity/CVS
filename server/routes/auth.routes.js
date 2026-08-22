const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { loginUser, registerUser, refreshToken, logoutUser } = require('../controllers/auth.controller');

const loginLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    message: { success: false, message: 'Too many login attempts. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false
});

router.post('/login', loginLimiter, loginUser);
router.post('/register', registerUser);
router.post('/refresh', refreshToken);
router.post('/logout', logoutUser);

module.exports = router;
