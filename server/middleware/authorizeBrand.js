/**
 * Tenant scoping middleware (single-tenant in v1, multi-tenant-ready scaffolding).
 *
 * Sets req.brandFilter to an object that record queries can spread:
 *   - dealer: { dealerCode } so they only see their own records
 *   - auditor / admin: {} (full visibility within this deployment)
 *
 * The legacy export name `authorizeBrand` is kept so existing route imports
 * continue to work; new code should import `tenantScope` from `tenantScope.js`.
 */
const tenantScope = (req, res, next) => {
    const user = req.user;
    if (!user) {
        return res.status(401).json({ message: 'Unauthorized: No authenticated user.' });
    }

    if (user.role === 'dealer') {
        if (!user.dealerCode) {
            return res.status(403).json({
                message: 'Forbidden: Dealer account is missing a dealerCode. Contact your administrator.'
            });
        }
        req.brandFilter = { dealerCode: user.dealerCode };
    } else {
        req.brandFilter = {};
    }

    next();
};

const roleGuard = (...allowedRoles) => (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
        return res.status(403).json({
            message: `Forbidden: This action requires one of these roles: ${allowedRoles.join(', ')}.`
        });
    }
    next();
};

module.exports = { authorizeBrand: tenantScope, tenantScope, roleGuard };
