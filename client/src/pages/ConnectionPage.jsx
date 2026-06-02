import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Database, Wifi, Loader2, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSystemStatus, connectSystem } from '../services/api';

const StatusPill = ({ ok, label }) => (
    <span className={`pill ${ok ? 'pill-emerald' : 'pill-rose'}`}>
        {ok ? <CheckCircle2 size={11} /> : <XCircle size={11} />} {label}
    </span>
);

const ConnectionPage = ({ embedded = false, onComplete }) => {
    const [status, setStatus] = useState(null);
    const [mongoUri, setMongoUri] = useState('mongodb://localhost:27017/claim-platform');
    const [redisUrl, setRedisUrl] = useState('redis://localhost:6379');
    const [busy, setBusy] = useState(false);
    const [restartRequired, setRestartRequired] = useState(false);

    const reload = async () => {
        try {
            const { data } = await getSystemStatus();
            setStatus(data?.data);
        } catch (e) {
            setStatus({ mongo: { connected: false }, redis: { connected: false }, needsConfiguration: true });
        }
    };
    useEffect(() => { reload(); const id = setInterval(reload, 5000); return () => clearInterval(id); }, []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            setBusy(true);
            const payload = {};
            if (mongoUri) payload.mongoUri = mongoUri;
            if (redisUrl) payload.redisUrl = redisUrl;
            const { data } = await connectSystem(payload);
            toast.success('Connected. Settings saved to server/.env.');
            if (data.data?.redisRestartRequired) setRestartRequired(true);
            await reload();
            if (data.data?.mongoReconnected && !data.data?.redisRestartRequired && onComplete) onComplete();
        } catch (err) {
            toast.error(err.response?.data?.message || err.message);
        } finally {
            setBusy(false);
        }
    };

    const Wrapper = ({ children }) => embedded
        ? <div className="min-h-screen bg-surface-base flex items-center justify-center px-4 py-10">{children}</div>
        : <div className="space-y-5 max-w-2xl">{children}</div>;

    return (
        <Wrapper>
            <motion.div
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="w-full max-w-2xl"
            >
                {!embedded && (
                    <div className="mb-5">
                        <h1 className="text-display-2 text-ink-900">Connection</h1>
                        <p className="text-sm text-ink-500 mt-1">
                            Configure how the platform connects to MongoDB and Redis.
                        </p>
                    </div>
                )}

                <div className="card p-6">
                    {embedded && (
                        <div className="flex items-center gap-2 mb-5">
                            <div className="w-9 h-9 rounded-lg bg-brand-600 flex items-center justify-center text-white font-semibold">CP</div>
                            <div>
                                <h2 className="text-display-2 text-ink-900">Connect MongoDB & Redis</h2>
                                <p className="text-xs text-ink-500">Required before the platform can run.</p>
                            </div>
                        </div>
                    )}

                    {/* Live status row */}
                    <div className="flex flex-wrap gap-2 mb-5 text-xs">
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-surface-muted">
                            <Database size={14} className="text-ink-500" />
                            <span className="font-medium text-ink-700">MongoDB</span>
                            <StatusPill ok={!!status?.mongo?.connected} label={status?.mongo?.connected ? 'connected' : 'down'} />
                        </div>
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-surface-muted">
                            <Wifi size={14} className="text-ink-500" />
                            <span className="font-medium text-ink-700">Redis</span>
                            <StatusPill ok={!!status?.redis?.connected} label={status?.redis?.connected ? 'connected' : 'down'} />
                        </div>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-xs font-medium text-ink-700 mb-1.5">MongoDB connection URI</label>
                            <input
                                type="text"
                                value={mongoUri}
                                onChange={(e) => setMongoUri(e.target.value)}
                                placeholder="mongodb://localhost:27017/claim-platform"
                                className="input font-mono text-xs"
                            />
                            <p className="text-[11px] text-ink-400 mt-1">Format: mongodb[+srv]://[user:pass@]host[:port]/database</p>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-ink-700 mb-1.5">Redis connection URL</label>
                            <input
                                type="text"
                                value={redisUrl}
                                onChange={(e) => setRedisUrl(e.target.value)}
                                placeholder="redis://localhost:6379"
                                className="input font-mono text-xs"
                            />
                            <p className="text-[11px] text-ink-400 mt-1">Format: redis://[user:pass@]host[:port][/db]</p>
                        </div>

                        <button type="submit" disabled={busy} className="btn btn-primary w-full">
                            {busy && <Loader2 size={14} className="animate-spin" />}
                            Test &amp; save connection
                        </button>
                    </form>

                    {restartRequired && (
                        <div className="mt-4 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded p-3 flex items-start gap-2">
                            <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                            <span>
                                Redis URL was changed. Restart the server (<span className="font-mono">npm start</span>) so the Socket.io
                                Redis adapter binds to the new instance.
                            </span>
                        </div>
                    )}
                </div>
            </motion.div>
        </Wrapper>
    );
};

export default ConnectionPage;
