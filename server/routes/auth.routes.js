const express = require('express');
const router = express.Router();
const { loginUser, registerUser, refreshToken, logoutUser } = require('../controllers/auth.controller');

router.post('/login', loginUser);
router.post('/register', registerUser);
router.post('/refresh', refreshToken);
router.post('/logout', logoutUser);

module.exports = router;
