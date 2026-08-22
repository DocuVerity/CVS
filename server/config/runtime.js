/**
 * Runtime configuration module — holds live config in memory instead of
 * mutating process.env. In a multi-instance deployment with Redis pub/sub,
 * this module can be extended to emit config changes to all replicas.
 */

let runtimeConfig = {
    MONGO_URI: process.env.MONGO_URI || null,
    REDIS_URL: process.env.REDIS_URL || null,
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID || null,
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY || null,
    AWS_REGION: process.env.AWS_REGION || 'ap-south-1',
    S3_BUCKET_NAME: process.env.S3_BUCKET_NAME || null,
    AWS_S3_BUCKET: process.env.AWS_S3_BUCKET || null
};

/**
 * Get a single config value.
 */
const get = (key) => {
    return runtimeConfig[key] !== undefined ? runtimeConfig[key] : process.env[key];
};

/**
 * Update one or more config values in memory. Does NOT write to .env.
 * Caller must call _writeEnvFile separately for persistence.
 */
const set = (updates) => {
    Object.assign(runtimeConfig, updates);
};

/**
 * Reload config from process.env (useful after .env file is updated and
 * process is restarted or dotenv.config() is called again).
 */
const reload = () => {
    runtimeConfig = {
        MONGO_URI: process.env.MONGO_URI || null,
        REDIS_URL: process.env.REDIS_URL || null,
        AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID || null,
        AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY || null,
        AWS_REGION: process.env.AWS_REGION || 'ap-south-1',
        S3_BUCKET_NAME: process.env.S3_BUCKET_NAME || null,
        AWS_S3_BUCKET: process.env.AWS_S3_BUCKET || null
    };
};

/**
 * Get all runtime config.
 */
const getAll = () => ({ ...runtimeConfig });

module.exports = { get, set, reload, getAll };
