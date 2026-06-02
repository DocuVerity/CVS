const jwt = require('jsonwebtoken');

const protect = (req, res, next) => {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        try {
            token = req.headers.authorization.split(' ')[1];
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            console.log('Decoded Token:', decoded); // Debug role
            req.user = decoded;
            next();
        } catch (error) {
            console.error('Token verification failed', error);
            res.status(401).json({ success: false, message: 'Not authorized, token failed' });
        }
    }

    if (!token) {
        res.status(401).json({ success: false, message: 'Not authorized, no token' });
    }
};

/**
 * Middleware to check if user has specific role(s)
 * @param {Array|String} allowedRoles - Array of allowed roles or single role string
 */
const checkRole = (...allowedRoles) => {
    return (req, res, next) => {
        if (!req.user || !req.user.role) {
            return res.status(403).json({
                success: false,
                message: 'Access denied: No role assigned'
            });
        }

        const userRole = req.user.role.toLowerCase();
        const allowed = allowedRoles.map(r => r.toLowerCase());

        if (allowed.includes(userRole)) {
            next();
        } else {
            res.status(403).json({
                success: false,
                message: `Access denied: Insufficient permissions. Required role(s): ${allowedRoles.join(', ')}`
            });
        }
    };
};

/**
 * Middleware to check if user can upload/edit documents
 * Auditors are restricted to read-only access
 */
const canUploadDocument = (req, res, next) => {
    if (!req.user || !req.user.role) {
        return res.status(403).json({
            success: false,
            message: 'Access denied: No role assigned'
        });
    }

    const userRole = req.user.role.toLowerCase();
    const allowedRoles = ['dealer', 'admin'];

    if (allowedRoles.includes(userRole)) {
        next();
    } else {
        res.status(403).json({
            success: false,
            message: 'Access denied: Auditors have read-only access and cannot upload or edit documents'
        });
    }
};

/**
 * Check if user can delete documents
 * Only admins can delete documents
 */
const canDeleteDocument = (req, res, next) => {
    const userRole = req.user?.role?.toLowerCase();

    if (userRole === 'admin') {
        next();
    } else {
        res.status(403).json({
            success: false,
            message: 'Access denied. Only admins can delete documents.'
        });
    }
};

const canApproveDocument = (req, res, next) => {
    // console.log('Checking approval permissions...');

    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: 'Not authorized: User identity missing'
        });
    }

    const userRole = req.user.role ? req.user.role.toLowerCase() : '';
    // console.log('Detected Role:', userRole);

    const allowedRoles = ['admin', 'auditor', 'dealer'];

    if (allowedRoles.includes(userRole)) {
        next();
    } else {
        res.status(403).json({
            success: false,
            message: `Access denied: You need permission to approve/reject. Your role is: '${userRole}'`
        });
    }
};

module.exports = { protect, checkRole, canUploadDocument, canDeleteDocument, canApproveDocument };
