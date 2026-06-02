/**
 * requestContext — assigns a correlation ID per request so logs can be tied
 * across services. The ID is exposed on req.cid and echoed in the X-Correlation-Id
 * response header. Workers and the python service see it via the same header.
 */
const crypto = require('crypto');

const requestContext = (req, res, next) => {
    const cid = req.headers['x-correlation-id'] || crypto.randomBytes(8).toString('hex');
    req.cid = cid;
    res.setHeader('X-Correlation-Id', cid);
    next();
};

module.exports = { requestContext };
