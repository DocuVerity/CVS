/**
 * Tiny structured JSON logger. No dependencies.
 *
 *   const log = require('./services/logger').child({ component: 'auditPipeline' });
 *   log.info('upload received', { chassis, lotType });
 *   log.error('python service unreachable', { url, err: err.message });
 *
 * In NODE_ENV=development the output is pretty-printed for humans; everywhere
 * else it's one JSON line per record so log shippers can ingest cleanly.
 */

const PRETTY = process.env.NODE_ENV !== 'production';

const _emit = (level, base, msg, extra) => {
    const record = {
        ts: new Date().toISOString(),
        level,
        msg,
        ...base,
        ...(extra || {})
    };
    if (PRETTY) {
        const tail = Object.keys(record)
            .filter((k) => !['ts', 'level', 'msg'].includes(k))
            .map((k) => `${k}=${typeof record[k] === 'object' ? JSON.stringify(record[k]) : record[k]}`)
            .join(' ');
        console.log(`[${level}] ${msg}${tail ? '  ' + tail : ''}`);
    } else {
        console.log(JSON.stringify(record));
    }
};

const make = (base = {}) => ({
    debug: (msg, extra) => _emit('debug', base, msg, extra),
    info: (msg, extra) => _emit('info', base, msg, extra),
    warn: (msg, extra) => _emit('warn', base, msg, extra),
    error: (msg, extra) => _emit('error', base, msg, extra),
    child: (extra) => make({ ...base, ...extra })
});

module.exports = make();
