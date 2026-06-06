import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Database, Wifi, Loader2, CheckCircle2, XCircle, AlertTriangle, Cloud, Container, Pencil, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import {
    getSystemStatus,
    connectSystem,
    autoProvisionMongo,
    autoProvisionRedis,
    configureS3
} from '../services/api';

const StatusPill = ({ ok, label }) => (
    <span className={`pill ${ok ? 'pill-emerald' : 'pill-rose'}`}>
        {ok ? <CheckCircle2 size={11} /> : <XCircle size={11} />} {label}
    </span>
);

const ModeTabs = ({ mode, onChange, dockerOk }) => (
    <div className="inline-flex rounded-md border border-ink-200 bg-surface-muted p-0.5 text-xs mb-3">
        <button
            type="button"
            onClick={() => onChange('auto')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 ${mode === 'auto' ? 'bg-white shadow-sm font-medium text-ink-900' : 'text-ink-500'}`}
            title={dockerOk ? 'Provision via Docker' : 'Docker not detected'}
        >
            <Sparkles size={12} /> Auto (Docker)
        </button>
        <button
            type="button"
            onClick={() => onChange('manual')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 ${mode === 'manual' ? 'bg-white shadow-sm font-medium text-ink-900' : 'text-ink-500'}`}
        >
            <Pencil size={12} /> Manual URI
        </button>
    </div>
);

const ConnectionPage = ({ embedded = false, onComplete }) => {
    const [status, setStatus] = useState(null);
    const [mongoUri, setMongoUri] = useState('mongodb://localhost:27017/claim-platform');
    const [redisUrl, setRedisUrl] = useState('redis://localhost:6379');
    const [mongoMode, setMongoMode] = useState('auto');
    const [redisMode, setRedisMode] = useState('auto');
    const [busy, setBusy] = useState({ mongo: false, redis: false, manual: false, s3: false });
    const [restartRequired, setRestartRequired] = useState(false);

    const [s3, setS3] = useState({
        accessKeyId: '',
        secretAccessKey: '',
        region: 'ap-south-1',
        bucket: ''
    });

    const reload = async () => {
        try {
            const { data } = await getSystemStatus();
            setStatus(data?.data);
        } catch {
            setStatus({ mongo: { connected: false }, redis: { connected: false }, s3: { configured: false }, docker: { available: false }, needsConfiguration: true });
        }
    };
    useEffect(() => {
        reload();
        const id = setInterval(reload, 5000);
        return () => clearInterval(id);
    }, []);

    const dockerOk = !!status?.docker?.available;
    const mongoOk = !!status?.mongo?.connected;
    const redisOk = !!status?.redis?.connected;
    const s3Ok = !!status?.s3?.configured;
    const ready = mongoOk && redisOk;

    const setBusyKey = (k, v) => setBusy(prev => ({ ...prev, [k]: v }));

    const handleAutoMongo = async () => {
        if (!dockerOk) {
            toast.error('Docker is not running. Switch to Manual or start Docker Desktop.');
            return;
        }
        setBusyKey('mongo', true);
        try {
            const { data } = await autoProvisionMongo();
            toast.success(`MongoDB ${data.data.mode} — connected`);
            setMongoUri(data.data.uri);
            await reload();
        } catch (err) {
            toast.error(err.response?.data?.message || err.message);
        } finally {
            setBusyKey('mongo', false);
        }
    };

    const handleAutoRedis = async () => {
        if (!dockerOk) {
            toast.error('Docker is not running. Switch to Manual or start Docker Desktop.');
            return;
        }
        setBusyKey('redis', true);
        try {
            const { data } = await autoProvisionRedis();
            toast.success(`Redis ${data.data.mode} — saved (server restart required)`);
            setRedisUrl(data.data.url);
            if (data.data.redisRestartRequired) setRestartRequired(true);
            await reload();
        } catch (err) {
            toast.error(err.response?.data?.message || err.message);
        } finally {
            setBusyKey('redis', false);
        }
    };

    const handleManualSave = async (e) => {
        e?.preventDefault?.();
        const payload = {};
        if (mongoMode === 'manual' && mongoUri) payload.mongoUri = mongoUri;
        if (redisMode === 'manual' && redisUrl) payload.redisUrl = redisUrl;
        if (!payload.mongoUri && !payload.redisUrl) {
            toast.error('Switch at least one of Mongo / Redis to Manual to use this button.');
            return;
        }
        setBusyKey('manual', true);
        try {
            const { data } = await connectSystem(payload);
            toast.success('Connection settings saved.');
            if (data.data?.redisRestartRequired) setRestartRequired(true);
            await reload();
        } catch (err) {
            toast.error(err.response?.data?.message || err.message);
        } finally {
            setBusyKey('manual', false);
        }
    };

    const handleS3 = async (e) => {
        e?.preventDefault?.();
        if (!s3.accessKeyId || !s3.secretAccessKey || !s3.bucket) {
            toast.error('Access key, secret, and bucket are required.');
            return;
        }
        setBusyKey('s3', true);
        try {
            const { data } = await configureS3(s3);
            toast.success(`S3 bucket ${data.data.bucket} validated.`);
            await reload();
        } catch (err) {
            toast.error(err.response?.data?.message || err.message);
        } finally {
            setBusyKey('s3', false);
        }
    };

    const Wrapper = ({ children }) => embedded
        ? <div className="min-h-screen bg-surface-base flex items-center justify-center px-4 py-10">{children}</div>
        : <div className="space-y-5 max-w-3xl">{children}</div>;

    return (
        <Wrapper>
            <motion.div
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="w-full max-w-3xl"
            >
                {!embedded && (
                    <div className="mb-5">
                        <h1 className="text-display-2 text-ink-900">Connection</h1>
                        <p className="text-sm text-ink-500 mt-1">
                            One-shot setup for the platform's dependencies.
                        </p>
                    </div>
                )}

                <div className="card p-6 space-y-6">
                    {embedded && (
                        <div className="flex items-center gap-2">
                            <div className="w-9 h-9 rounded-lg bg-brand-600 flex items-center justify-center text-white font-semibold">CP</div>
                            <div>
                                <h2 className="text-display-2 text-ink-900">Set up the platform</h2>
                                <p className="text-xs text-ink-500">Auto-provision MongoDB and Redis, then add your S3 credentials.</p>
                            </div>
                        </div>
                    )}

                    {/* Live status row */}
                    <div className="flex flex-wrap gap-2 text-xs">
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-surface-muted">
                            <Container size={14} className="text-ink-500" />
                            <span className="font-medium text-ink-700">Docker</span>
                            <StatusPill ok={dockerOk} label={dockerOk ? 'available' : 'unavailable'} />
                        </div>
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-surface-muted">
                            <Database size={14} className="text-ink-500" />
                            <span className="font-medium text-ink-700">MongoDB</span>
                            <StatusPill ok={mongoOk} label={mongoOk ? 'connected' : 'down'} />
                        </div>
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-surface-muted">
                            <Wifi size={14} className="text-ink-500" />
                            <span className="font-medium text-ink-700">Redis</span>
                            <StatusPill ok={redisOk} label={redisOk ? 'connected' : 'down'} />
                        </div>
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-surface-muted">
                            <Cloud size={14} className="text-ink-500" />
                            <span className="font-medium text-ink-700">S3</span>
                            <StatusPill ok={s3Ok} label={s3Ok ? (status?.s3?.bucket || 'configured') : 'not set'} />
                        </div>
                    </div>

                    {/* MongoDB */}
                    <section>
                        <div className="flex items-center justify-between mb-2">
                            <h3 className="text-sm font-semibold text-ink-900 flex items-center gap-2">
                                <Database size={14} /> MongoDB
                            </h3>
                            <ModeTabs mode={mongoMode} onChange={setMongoMode} dockerOk={dockerOk} />
                        </div>
                        {mongoMode === 'auto' ? (
                            <div className="space-y-2">
                                <p className="text-xs text-ink-500">
                                    Spins up <span className="font-mono">cvs_mongo</span> on <span className="font-mono">localhost:27017</span> with a randomized root password. Idempotent — re-running reuses the existing container.
                                </p>
                                <button
                                    type="button"
                                    onClick={handleAutoMongo}
                                    disabled={busy.mongo || !dockerOk}
                                    className="btn btn-primary"
                                >
                                    {busy.mongo && <Loader2 size={14} className="animate-spin" />}
                                    {mongoOk ? 'Re-provision MongoDB' : 'Provision MongoDB'}
                                </button>
                                {!dockerOk && (
                                    <p className="text-[11px] text-amber-700">Docker isn't reachable. Start Docker Desktop, or switch to Manual.</p>
                                )}
                            </div>
                        ) : (
                            <div>
                                <input
                                    type="text"
                                    value={mongoUri}
                                    onChange={(e) => setMongoUri(e.target.value)}
                                    placeholder="mongodb://localhost:27017/claim-platform"
                                    className="input font-mono text-xs"
                                />
                                <p className="text-[11px] text-ink-400 mt-1">Format: mongodb[+srv]://[user:pass@]host[:port]/database</p>
                            </div>
                        )}
                    </section>

                    {/* Redis */}
                    <section>
                        <div className="flex items-center justify-between mb-2">
                            <h3 className="text-sm font-semibold text-ink-900 flex items-center gap-2">
                                <Wifi size={14} /> Redis
                            </h3>
                            <ModeTabs mode={redisMode} onChange={setRedisMode} dockerOk={dockerOk} />
                        </div>
                        {redisMode === 'auto' ? (
                            <div className="space-y-2">
                                <p className="text-xs text-ink-500">
                                    Spins up <span className="font-mono">cvs_redis</span> on <span className="font-mono">localhost:6379</span>. Server restart required after provisioning so the Socket.io adapter binds.
                                </p>
                                <button
                                    type="button"
                                    onClick={handleAutoRedis}
                                    disabled={busy.redis || !dockerOk}
                                    className="btn btn-primary"
                                >
                                    {busy.redis && <Loader2 size={14} className="animate-spin" />}
                                    {redisOk ? 'Re-provision Redis' : 'Provision Redis'}
                                </button>
                                {!dockerOk && (
                                    <p className="text-[11px] text-amber-700">Docker isn't reachable. Start Docker Desktop, or switch to Manual.</p>
                                )}
                            </div>
                        ) : (
                            <div>
                                <input
                                    type="text"
                                    value={redisUrl}
                                    onChange={(e) => setRedisUrl(e.target.value)}
                                    placeholder="redis://localhost:6379"
                                    className="input font-mono text-xs"
                                />
                                <p className="text-[11px] text-ink-400 mt-1">Format: redis://[user:pass@]host[:port][/db]</p>
                            </div>
                        )}
                    </section>

                    {(mongoMode === 'manual' || redisMode === 'manual') && (
                        <button
                            type="button"
                            onClick={handleManualSave}
                            disabled={busy.manual}
                            className="btn btn-primary w-full"
                        >
                            {busy.manual && <Loader2 size={14} className="animate-spin" />}
                            Test &amp; save manual connection(s)
                        </button>
                    )}

                    {restartRequired && (
                        <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded p-3 flex items-start gap-2">
                            <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                            <span>
                                Redis URL was changed. Restart the server (<span className="font-mono">npm start</span>) so the Socket.io
                                Redis adapter binds to the new instance.
                            </span>
                        </div>
                    )}

                    {/* S3 — visible always; only saves when filled out */}
                    <section className="border-t border-ink-100 pt-5">
                        <h3 className="text-sm font-semibold text-ink-900 flex items-center gap-2 mb-2">
                            <Cloud size={14} /> S3 (document storage)
                        </h3>
                        <p className="text-xs text-ink-500 mb-3">
                            S3 isn't a boot requirement, but document uploads will fail until configured. Validates with a HEAD on the bucket before saving — wrong region or revoked keys are rejected.
                        </p>
                        <form onSubmit={handleS3} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-medium text-ink-700 mb-1">Access Key ID</label>
                                <input type="text" autoComplete="off" value={s3.accessKeyId} onChange={(e) => setS3(s => ({ ...s, accessKeyId: e.target.value }))} placeholder="AKIA..." className="input font-mono text-xs" />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-ink-700 mb-1">Secret Access Key</label>
                                <input type="password" autoComplete="new-password" value={s3.secretAccessKey} onChange={(e) => setS3(s => ({ ...s, secretAccessKey: e.target.value }))} className="input font-mono text-xs" />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-ink-700 mb-1">Region</label>
                                <input type="text" value={s3.region} onChange={(e) => setS3(s => ({ ...s, region: e.target.value }))} placeholder="ap-south-1" className="input font-mono text-xs" />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-ink-700 mb-1">Bucket name</label>
                                <input type="text" value={s3.bucket} onChange={(e) => setS3(s => ({ ...s, bucket: e.target.value }))} placeholder="my-cvs-docs" className="input font-mono text-xs" />
                            </div>
                            <div className="md:col-span-2">
                                <button type="submit" disabled={busy.s3} className="btn btn-primary">
                                    {busy.s3 && <Loader2 size={14} className="animate-spin" />}
                                    {s3Ok ? 'Re-validate &amp; save S3' : 'Validate &amp; save S3'}
                                </button>
                                {s3Ok && (
                                    <span className="ml-3 text-[11px] text-ink-500">Bucket on file: <span className="font-mono">{status?.s3?.bucket}</span></span>
                                )}
                            </div>
                        </form>
                    </section>

                    {embedded && ready && (
                        <button
                            type="button"
                            onClick={() => onComplete?.()}
                            className="btn btn-primary w-full"
                        >
                            <CheckCircle2 size={14} /> Continue to platform
                        </button>
                    )}
                </div>
            </motion.div>
        </Wrapper>
    );
};

export default ConnectionPage;
