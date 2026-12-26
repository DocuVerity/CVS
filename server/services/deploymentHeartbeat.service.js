const axios = require('axios');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const env = require('../config/env');

const RETRY_LIMIT = 5;
const RETRY_INTERVAL_MS = 2 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15000;
const STATE_FILE = path.join(__dirname, '..', '.heartbeat-state.json');
const RESTRICTION_MARKER = path.join(__dirname, '..', '.heartbeat-restricted');

function defaultState() {
    return {
        version: 1,
        restricted: false,
        restrictedAt: null,
        reason: null,
        retryActive: false,
        retryStartedAt: null,
        retriesCompleted: 0,
        nextRetryAt: null
    };
}

function failClosedState(reason) {
    return {
        ...defaultState(),
        restricted: true,
        restrictedAt: new Date().toISOString(),
        reason
    };
}

function validState(saved) {
    return saved &&
        saved.version === 1 &&
        typeof saved.restricted === 'boolean' &&
        typeof saved.retryActive === 'boolean' &&
        Number.isInteger(saved.retriesCompleted) &&
        saved.retriesCompleted >= 0 &&
        saved.retriesCompleted <= RETRY_LIMIT &&
        (saved.restrictedAt === null ||
            (typeof saved.restrictedAt === 'string' &&
                Number.isFinite(Date.parse(saved.restrictedAt)))) &&
        (saved.retryStartedAt === null ||
            (typeof saved.retryStartedAt === 'string' &&
                Number.isFinite(Date.parse(saved.retryStartedAt)))) &&
        (saved.nextRetryAt === null ||
            (typeof saved.nextRetryAt === 'string' &&
                Number.isFinite(Date.parse(saved.nextRetryAt)))) &&
        (saved.reason === null || typeof saved.reason === 'string') &&
        (!saved.retryActive ||
            (saved.retryStartedAt !== null &&
                saved.nextRetryAt !== null &&
                !saved.restricted));
}

function loadState() {
    // A restriction marker always overrides the ordinary state file.
    try {
        fs.statSync(RESTRICTION_MARKER);
        return {
            state: failClosedState('A persisted application restriction is active.'),
            corrupted: false
        };
    } catch (error) {
        if (error.code !== 'ENOENT') {
            return {
                state: failClosedState('Restriction marker could not be checked safely.'),
                corrupted: true
            };
        }
    }

    try {
        const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));

        if (!validState(saved)) {
            return {
                state: failClosedState('Heartbeat state validation failed.'),
                corrupted: true
            };
        }

        return { state: saved, corrupted: false };
    } catch (error) {
        if (error.code === 'ENOENT') {
            return {
                state: failClosedState('Heartbeat state file is missing.'),
                corrupted: true
            };
        }

        return {
            state: failClosedState('Heartbeat state could not be read safely.'),
            corrupted: true
        };
    }
}

const loaded = loadState();
const state = loaded.state;

let timer = null;
let started = false;
let stopped = false;
let requestInProgress = false;
const stateChangeListeners = new Set();
let persistenceFailed = false;
let startupAuthorized = env.NODE_ENV !== 'production';

function persistState() {
    const tempFile = `${STATE_FILE}.tmp`;

    fs.writeFileSync(tempFile, JSON.stringify(state, null, 2), {
        encoding: 'utf8',
        mode: 0o600
    });

    fs.renameSync(tempFile, STATE_FILE);
}

if (loaded.corrupted) {
    console.error('[Heartbeat] SECURITY: Invalid state detected. Access is restricted.');

    try {
        persistState();
    } catch (error) {
        persistenceFailed = true;
        console.error('[Heartbeat] Could not persist fail-closed state:', error.message);
    }
}

function scheduleAt(timestamp, callback) {
    if (stopped) return;

    clearTimeout(timer);

    const delay = Math.max(0, timestamp - Date.now());

    timer = setTimeout(() => {
        timer = null;

        if (stopped) return;

        Promise.resolve(callback()).catch(error => {
            console.error('[Heartbeat] Scheduled operation failed:', error.message);
        });
    }, delay);

    if (timer.unref) timer.unref();
}

function scheduleNormalHeartbeat() {
    scheduleAt(
        Date.now() + env.HEARTBEAT_INTERVAL_SECONDS * 1000,
        runInitialHeartbeat
    );
}

function scheduleRetry() {
    if (!state.retryActive || state.restricted) return;

    scheduleAt(Date.parse(state.nextRetryAt), executeRetry);
}

function scheduleRecoveryProbe() {
    if (!state.restricted) return;

    scheduleAt(Date.now() + RETRY_INTERVAL_MS, runRecoveryProbe);
}

function notifyStateChange() {
    const snapshot = getStatus();

    for (const listener of stateChangeListeners) {
        try {
            listener(snapshot);
        } catch (error) {
            console.error('[Heartbeat] State listener failed:', error.message);
        }
    }
}

function onStateChange(listener) {
    if (typeof listener !== 'function') {
        throw new TypeError('State-change listener must be a function.');
    }

    stateChangeListeners.add(listener);
    return () => stateChangeListeners.delete(listener);
}

function setRestricted(reason) {
    startupAuthorized = false;
    state.restricted = true;
    state.restrictedAt = state.restrictedAt || new Date().toISOString();
    state.reason = reason;
    state.retryActive = false;
    state.nextRetryAt = null;

    try {
        // Write the durable restriction marker before updating ordinary state.
        fs.writeFileSync(RESTRICTION_MARKER, JSON.stringify({
            restrictedAt: state.restrictedAt,
            reason
        }), { encoding: 'utf8', mode: 0o600 });

        persistState();
        persistenceFailed = false;
    } catch (error) {
        console.error('[Heartbeat] CRITICAL: Restriction marker write failed:', error.message);

        // Fallback: persist the restricted state even if marker creation fails.
        try {
            persistState();
            persistenceFailed = false;
            console.error('[Heartbeat] Restriction persisted using the state-file fallback.');
        } catch (fallbackError) {
            persistenceFailed = true;
            console.error('[Heartbeat] CRITICAL: Both restriction persistence methods failed:', fallbackError.message);
        }
    }

    notifyStateChange();
    console.error('[Heartbeat] APPLICATION RESTRICTED:', reason);
}

function restoreAccess() {
    const wasRestricted = state.restricted;

    state.restricted = false;
    state.restrictedAt = null;
    state.reason = null;
    state.retryActive = false;
    state.retryStartedAt = null;
    state.retriesCompleted = 0;
    state.nextRetryAt = null;

    try {
        // Persist recovery first. Only then remove the authoritative marker.
        persistState();

        try {
            fs.unlinkSync(RESTRICTION_MARKER);
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }

        persistenceFailed = false;
    } catch (error) {
        // Marker remains authoritative if recovery cannot be completed.
        persistenceFailed = true;
        state.restricted = true;
        state.restrictedAt = new Date().toISOString();
        state.reason = 'Could not persist heartbeat recovery state.';

        console.error('[Heartbeat] CRITICAL: Recovery persistence failed:', error.message);
        return false;
    }
    startupAuthorized = true;

    notifyStateChange();

    if (wasRestricted) {
        console.log('[Heartbeat] Communication restored. Application access enabled.');
    }

    return true;
}

function isConfigured() {
    return Boolean(
        env.HEARTBEAT_MONITOR_URL &&
        env.HEARTBEAT_DEPLOYMENT_ID &&
        env.HEARTBEAT_DEPLOYMENT_TOKEN
    );
}

async function sendHeartbeat() {
    if (!isConfigured()) {
        throw new Error('Heartbeat configuration is incomplete');
    }

    if (
        env.NODE_ENV === 'production' &&
        !env.HEARTBEAT_MONITOR_URL.startsWith('https://')
    ) {
        throw new Error('HTTPS is required for production heartbeat communication');
    }

    const nonce = crypto.randomBytes(32).toString('hex');

    const response = await axios.post(
        `${env.HEARTBEAT_MONITOR_URL.replace(/\/+$/, '')}/api/heartbeat`,
        { nonce },
        {
            timeout: REQUEST_TIMEOUT_MS,
            headers: {
                Authorization: `Bearer ${env.HEARTBEAT_DEPLOYMENT_TOKEN}`,
                Accept: 'application/json'
            }
        }
    );

    const data = response.data;

    if (
        response.status !== 200 ||
        data?.success !== true ||
        data?.deployment?.id !== env.HEARTBEAT_DEPLOYMENT_ID ||
        data?.deployment?.status !== 'ACTIVE' ||
        typeof data?.receivedAt !== 'string' ||
        data?.nonce !== nonce ||
        typeof data?.signature !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(data.signature)
    ) {
        throw new Error('Invalid heartbeat response');
    }

    const serverTimestamp = Date.parse(data.receivedAt);

    if (
        !Number.isFinite(serverTimestamp) ||
        Math.abs(Date.now() - serverTimestamp) > 120000
    ) {
        throw new Error('Heartbeat response timestamp is invalid or expired');
    }

    const credentialHash = crypto
        .createHash('sha256')
        .update(env.HEARTBEAT_DEPLOYMENT_TOKEN)
        .digest();

    const canonicalPayload = [
        'heartbeat-response-v1',
        data.deployment.id,
        data.deployment.status,
        data.receivedAt,
        nonce
    ].join('\n');

    const expectedSignature = crypto
        .createHmac('sha256', credentialHash)
        .update(canonicalPayload, 'utf8')
        .digest();

    const suppliedSignature = Buffer.from(data.signature, 'hex');

    if (
        suppliedSignature.length !== expectedSignature.length ||
        !crypto.timingSafeEqual(expectedSignature, suppliedSignature)
    ) {
        throw new Error('Heartbeat response signature verification failed');
    }

    return true;
}

function beginRetryWindow() {
    state.retryActive = true;
    state.retryStartedAt = new Date().toISOString();
    state.retriesCompleted = 0;
    state.nextRetryAt = new Date(Date.now() + RETRY_INTERVAL_MS).toISOString();

    try {
        persistState();
    } catch (error) {
        setRestricted('Could not persist heartbeat retry state safely.');
        scheduleRecoveryProbe();
        return;
    }

    console.warn('[Heartbeat] Retry window started. Five additional attempts permitted.');
    scheduleRetry();
}

async function runInitialHeartbeat() {
    if (stopped || requestInProgress || state.restricted || state.retryActive) return;

    requestInProgress = true;

    try {
        console.log('[Heartbeat] Sending heartbeat...');

        await sendHeartbeat();

        if (stopped) return;

        console.log('[Heartbeat] Valid response received.');

        if (restoreAccess()) {
            scheduleNormalHeartbeat();
        } else {
            scheduleRecoveryProbe();
        }
    } catch (error) {
        if (stopped) return;

        console.error('[Heartbeat] Initial/periodic request failed:', error.message);
        beginRetryWindow();
    } finally {
        requestInProgress = false;
    }
}

async function executeRetry() {
    if (stopped || requestInProgress || !state.retryActive) return;

    requestInProgress = true;

    try {
        console.log(
            `[Heartbeat] Executing retry ${state.retriesCompleted + 1}/${RETRY_LIMIT}...`
        );

        await sendHeartbeat();

        if (stopped) return;

        console.log('[Heartbeat] Valid response received during retry.');

        if (restoreAccess()) {
            scheduleNormalHeartbeat();
        } else {
            scheduleRecoveryProbe();
        }

        return;
    } catch (error) {
        if (stopped) return;

        console.error('[Heartbeat] Retry failed:', error.message);
    } finally {
        requestInProgress = false;
    }

    if (stopped || !state.retryActive) return;

    state.retriesCompleted += 1;

    if (state.retriesCompleted >= RETRY_LIMIT) {
        setRestricted(
            'Central heartbeat communication failed after five additional retries.'
        );
        scheduleRecoveryProbe();
        return;
    }

    state.nextRetryAt = new Date(Date.now() + RETRY_INTERVAL_MS).toISOString();

    try {
        persistState();
    } catch (error) {
        setRestricted('Could not persist heartbeat retry progress safely.');
        scheduleRecoveryProbe();
        return;
    }

    console.warn(
        `[Heartbeat] Retry ${state.retriesCompleted}/${RETRY_LIMIT} failed. Next retry in 2 minutes.`
    );

    scheduleRetry();
}

async function runRecoveryProbe() {
    if (stopped || requestInProgress || !state.restricted) return;

    requestInProgress = true;

    try {
        console.log('[Heartbeat] Checking central communication for recovery...');

        await sendHeartbeat();

        if (stopped) return;

        if (restoreAccess()) {
            scheduleNormalHeartbeat();
        } else {
            scheduleRecoveryProbe();
        }
    } catch (error) {
        if (stopped) return;

        console.error('[Heartbeat] Recovery probe failed:', error.message);
        scheduleRecoveryProbe();
    } finally {
        requestInProgress = false;
    }
}

function heartbeatMiddleware(req, res, next) {
    if (!getStatus().restricted) return next();

    const isDiagnostic =
        req.method === 'OPTIONS' ||
        req.path === '/health' ||
        req.path === '/api/health' ||
        req.path.startsWith('/api/health/') ||
        req.path === '/api/system/status';

    if (isDiagnostic) return next();

    return res.status(503).json({
        success: false,
        code: 'APPLICATION_RESTRICTED',
        message: 'Application access is temporarily restricted because central authorization could not be verified.',
        restricted: true
    });
}

function start() {
    if (started) return;

    if (env.NODE_ENV === 'production') startupAuthorized = false;

    started = true;
    stopped = false;

    if (!isConfigured()) {
        const message = 'Heartbeat configuration is incomplete.';

        if (env.NODE_ENV === 'production') {
            setRestricted(message);
            console.error('[Heartbeat]', message);
        } else {
            console.warn('[Heartbeat]', message, 'Development mode: heartbeat disabled.');
        }

        return;
    }

    console.log('[Heartbeat] Module started.');
    console.log('[Heartbeat] Deployment:', env.HEARTBEAT_DEPLOYMENT_ID);
    console.log('[Heartbeat] Interval:', env.HEARTBEAT_INTERVAL_SECONDS, 'seconds');

    if (state.restricted) {
        console.warn('[Heartbeat] Restart detected while restricted. Recovery checks will resume.');
        runRecoveryProbe().catch(error => {
            console.error('[Heartbeat] Startup recovery error:', error.message);
        });
    } else if (state.retryActive) {
        console.warn(
            `[Heartbeat] Resuming retry window: ${state.retriesCompleted}/${RETRY_LIMIT} failed attempts completed.`
        );
        scheduleRetry();
    } else {
        runInitialHeartbeat().catch(error => {
            console.error('[Heartbeat] Startup error:', error.message);
        });
    }
}

function stop() {
    stopped = true;
    clearTimeout(timer);
    timer = null;
}

function getStatus() {
    return {
        configured: isConfigured(),
        restricted: state.restricted || persistenceFailed || !startupAuthorized,
        restrictedAt: state.restrictedAt,
        reason: state.reason,
        retryActive: state.retryActive,
        retryStartedAt: state.retryStartedAt,
        retriesCompleted: state.retriesCompleted,
        retryLimit: RETRY_LIMIT,
        nextRetryAt: state.nextRetryAt
    };
}

module.exports = {
    start,
    stop,
    middleware: heartbeatMiddleware,
    getStatus,
    onStateChange
};
