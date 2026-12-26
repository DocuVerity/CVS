/**
 * Environment Configuration Validator
 *
 * MONGO_URI and REDIS_URL are now optional — if they're missing the server
 * boots in "needs configuration" mode and the admin can wire them in via
 * /admin/connection. The other vars (JWT secrets, master key) are still
 * required because they're set at install time and never need to change at
 * runtime.
 */

const { z } = require('zod');

const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.string().default('5000'),
    // Central deployment heartbeat monitor (optional)
    HEARTBEAT_MONITOR_URL: z.string().url().optional(),
    HEARTBEAT_DEPLOYMENT_ID: z.string().uuid().optional(),
    HEARTBEAT_DEPLOYMENT_TOKEN: z.string().min(32).optional(),
    HEARTBEAT_INTERVAL_SECONDS: z.coerce.number().int().positive().default(60),

    // Optional now — wired in via the Connection page if missing.
    MONGO_URI: z.string().url({ message: 'MONGO_URI must be a valid URL' }).optional(),
    REDIS_URL: z.string().url({ message: 'REDIS_URL must be a valid URL' }).optional(),

    JWT_SECRET: z.string().min(32, { message: 'JWT_SECRET must be at least 32 characters long' }),
    JWT_REFRESH_SECRET: z.string().min(32, { message: 'JWT_REFRESH_SECRET must be at least 32 characters long' }),
    JWT_ACCESS_EXPIRES: z.string().default('15m'),
    JWT_REFRESH_EXPIRES: z.string().default('7d'),

    AWS_S3_BUCKET: z.string().optional(),
    AWS_ACCESS_KEY_ID: z.string().optional(),
    AWS_SECRET_ACCESS_KEY: z.string().optional(),
    AWS_REGION: z.string().default('ap-south-1'),

    CLIENT_URL: z.string().url().default('http://localhost:5173'),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
    console.error('\n❌ FATAL: Invalid environment configuration. Server cannot start.\n');
    parsedEnv.error.issues.forEach(issue => {
        console.error(`  • ${issue.path.join('.')} — ${issue.message}`);
    });
    process.exit(1);
}

module.exports = parsedEnv.data;
