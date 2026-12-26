require('dotenv').config(); // ← Must be FIRST so process.env is populated before validation

// ── Env validation MUST be first import — exits if misconfigured ──────────────
const env = require('./config/env');

// ────────────────────────────────────────────────────────────────────────────

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const { createClient } = require('redis');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = rateLimit;
const { RedisStore } = require('rate-limit-redis');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const initCronJobs = require('./services/cronJobs');
const deploymentHeartbeat = require('./services/deploymentHeartbeat.service');
const mongoose = require('mongoose');

const app = express();
const server = http.createServer(app);

const corsOptions = {
  origin: [
    env.CLIENT_URL,
    'http://localhost:5173',
    'http://localhost:3000',
    /^https:\/\/(cvs|cvs-.*)\.vercel\.app$/
  ].filter(Boolean),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};

app.use(helmet({
    contentSecurityPolicy: env.NODE_ENV === 'production' ? undefined : false,
    crossOriginEmbedderPolicy: env.NODE_ENV === 'production' ? undefined : false
}));
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(require('./middleware/requestContext.middleware').requestContext);
// The client polls GET /api/system/status every 10s (see client/src/App.jsx)
// to detect when Mongo/Redis come back after an outage and swap the Connection
// setup page for the normal app. Useful behavior, but it drowns out real request
// logs in dev — so we skip logging that one route while keeping everything else.
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev', {
    skip: (req) => req.url === '/api/system/status'
}));
// Central heartbeat restriction: before static files and application routes.
app.use(deploymentHeartbeat.middleware);
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ── Redis clients (only created if REDIS_URL is set; otherwise the admin
//    wires it in via /admin/connection and restarts the server) ──────────────
let pubClient = null;
let subClient = null;
const io = new Server(server, { cors: corsOptions });

io.use((socket, next) => {
    if (deploymentHeartbeat.getStatus().restricted) {
        const error = new Error('Application access is restricted');
        error.data = { code: 'APPLICATION_RESTRICTED' };
        return next(error);
    }

    next();
});

deploymentHeartbeat.onStateChange((status) => {
    if (!status.restricted) return;

    for (const socket of io.sockets.sockets.values()) {
        socket.emit('application-restricted', {
            code: 'APPLICATION_RESTRICTED'
        });
        socket.disconnect(true);
    }
});

if (env.REDIS_URL) {
    pubClient = createClient({ url: env.REDIS_URL, socket: { family: 0 } });
    subClient = pubClient.duplicate();
    pubClient.on('error', (err) => console.error('Redis Pub Client Error:', err.code || err.message || err));
    subClient.on('error', (err) => console.error('Redis Sub Client Error:', err.code || err.message || err));
    Promise.all([pubClient.connect(), subClient.connect()]).then(() => {
        io.adapter(createAdapter(pubClient, subClient));
        console.log('✅ Socket.io Redis adapter connected');
    }).catch(err => {
        console.error('❌ Socket.io Redis adapter connection failed:', err.message);
    });
} else {
    console.warn('⚠️  REDIS_URL not set — running without Redis. Configure via /admin/connection then restart.');
}
// ────────────────────────────────────────────────────────────────────────────

io.on('connection', (socket) => {
  console.log('✅ Client connected:', socket.id);

    // Client sends { role } on connection to join their role-scoped room
    socket.on('join-role-room', ({ role }) => {
        if (role) {
            const room = `${role}s`; // e.g. 'auditors'
            socket.join(room);
            console.log(`Socket ${socket.id} joined room: ${room}`);
        }
    });

  socket.on('disconnect', () => {
    console.log('❌ Client disconnected:', socket.id);
  });
});

// Make io + Redis pub client accessible to routes
app.set('io', io);
if (pubClient) app.set('redisPubClient', pubClient);

// ── Role-aware rate limiting (Redis-backed when available, in-memory otherwise) ────
const makeRateLimiter = (max) => rateLimit({
    windowMs: 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    store: pubClient ? new RedisStore({ sendCommand: (...args) => pubClient.sendCommand(args) }) : undefined,
    keyGenerator: (req) => {
        if (req.user) return `rl:${req.user._id}:${req.user.role}`;
        return ipKeyGenerator(req);
    },
    message: { message: 'Too many requests. Please slow down.' }
});

app.set('rateLimiter', {
    dealer: makeRateLimiter(100),
    auditor: makeRateLimiter(200),
    admin: makeRateLimiter(500),
    global: makeRateLimiter(200)
});

// ────────────────────────────────────────────────────────────────────────────

// ── Health Check Endpoint (used by NGINX load balancer) ───────────────────────
app.get('/health', async (req, res) => {
    const checks = { status: 'ok', uptime: process.uptime(), timestamp: new Date() };

    // MongoDB check
    checks.mongodb = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';

    // Redis check
    try {
        await pubClient.ping();
        checks.redis = 'connected';
    } catch {
        checks.redis = 'disconnected';
    }

    const healthy = checks.mongodb === 'connected' && checks.redis === 'connected';
    return res.status(healthy ? 200 : 503).json(checks);
});
// ────────────────────────────────────────────────────────────────────────────

connectDB();
initCronJobs();

// These all require Mongo to be alive; only kick them off when the connection actually opens.
// The 'open' event fires every time mongoose connects (including hot-reconnect from /api/system/connect).
mongoose.connection.on('open', () => {
    try {
        require('./config/dbListener')();
        require('./services/changeStream.service').initChangeStreams(io);
    } catch (e) {
        console.error('post-connect init failed:', e.message);
    }
});

app.use('/api/system', require('./routes/system.routes'));
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/dealers', require('./routes/dealer.routes'));
app.use('/api/auditors', require('./routes/auditor.routes'));
app.use('/api/setup', require('./routes/setup.routes'));
app.use('/api/verification-vendor', require('./routes/verificationVendor.routes'));
app.use('/api/engine', require('./routes/engineConfig.routes'));
app.use('/api/audit', require('./routes/auditPipeline.routes'));
app.use('/api/rules', require('./routes/rules.routes'));
app.use('/api/rule-schema', require('./routes/ruleSchema.routes'));
app.use('/api/document-guidelines', require('./routes/documentGuidelines.routes'));
app.use('/api/verification-rollups', require('./routes/verificationRollups.routes'));
app.use('/api/claim-eligibilities', require('./routes/claimEligibilities.routes'));
app.use('/api/field-definitions', require('./routes/fieldDefinition.routes'));
app.use('/api/taxonomy', require('./routes/taxonomy.routes'));
app.use('/api/ec2', require('./routes/ec2.routes'));
app.use('/api/audit-log', require('./routes/audit.routes'));
app.use('/api/health', require('./routes/health.routes'));
app.use('/api/analytics', require('./routes/analytics.routes'));
app.use('/api/ultimatum', require('./routes/ultimatum.routes'));

// ── Unified record routes ────────────────────────────────────────────────────
app.use('/api/sales-records', require('./routes/salesRecord.routes'));
app.use('/api/rto-records', require('./routes/rtoRecord.routes'));
app.use('/api/claims-records', require('./routes/claimsRecord.routes'));
app.use('/api/sales', require('./routes/salesRecord.routes'));
app.use('/api/rto', require('./routes/rtoRecord.routes'));
app.use('/api/claims', require('./routes/claimsRecord.routes'));
// ────────────────────────────────────────────────────────────────────────────

// QA routes
app.use('/api/qa', require('./routes/qa.routes'));


app.use((err, req, res, next) => {
  console.error('Unhandled Error:', err);
  res.status(500).json({
    success: false,
    message: err.message || 'Server Error',
    errors: err.errors || []
  });
});

const PORT = env.PORT || 5000;
server.listen(PORT, () => {
    deploymentHeartbeat.start();
    console.log(`🚀 Server running on port ${PORT} [${env.NODE_ENV}]`);
    console.log(`🔌 Socket.IO server ready on port ${PORT}`);
});
