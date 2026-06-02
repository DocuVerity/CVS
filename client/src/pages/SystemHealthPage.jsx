import React, { useEffect, useState } from 'react';
import {
    Activity, Database, Wifi, Cpu, Server, FileText, RefreshCcw,
    CheckCircle2, XCircle, AlertTriangle
} from 'lucide-react';
import { getFullHealth } from '../services/api';

const Pill = ({ status }) => {
    const cls = status === 'connected'
        ? 'bg-emerald-100 text-emerald-700'
        : status === 'unknown'
            ? 'bg-slate-100 text-slate-600'
            : 'bg-rose-100 text-rose-700';
    return <span className={`inline-flex items-center gap-1 text-xs font-medium uppercase px-2 py-0.5 rounded ${cls}`}>
        {status === 'connected' ? <CheckCircle2 size={12} /> : status === 'unknown' ? <AlertTriangle size={12} /> : <XCircle size={12} />}
        {status}
    </span>;
};

const SystemHealthPage = () => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const reload = async () => {
        try {
            setLoading(true);
            setError(null);
            const { data: payload } = await getFullHealth();
            setData(payload?.data);
        } catch (e) {
            setError(e.response?.data?.message || e.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        reload();
        const id = setInterval(reload, 15_000);
        return () => clearInterval(id);
    }, []);

    return (
        <div className="space-y-5">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
                        <Activity size={22} /> System Health
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Live status of every backing service + the last 50 admin actions.
                    </p>
                </div>
                <button onClick={reload} className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 text-sm rounded hover:bg-slate-50">
                    <RefreshCcw size={14} /> Refresh
                </button>
            </div>

            {error && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded p-3 flex items-center gap-2">
                    <AlertTriangle size={16} /> {error}
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <ServiceCard icon={Database} label="MongoDB" status={data?.mongodb} />
                <ServiceCard icon={Wifi} label="Redis" status={data?.redis} />
                <ServiceCard icon={Server} label="Python service" status={data?.pythonService} subtitle={data?.pythonServiceError} />
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2"><Cpu size={14} /> Engine</h3>
                {!data?.engine ? <div className="text-sm text-slate-400 mt-2">—</div> : (
                    <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div>
                            <div className="text-xs uppercase tracking-wide text-slate-500">Active</div>
                            <div className="font-medium text-slate-900 mt-0.5">{data.engine.engine || '—'}</div>
                        </div>
                        <div>
                            <div className="text-xs uppercase tracking-wide text-slate-500">AWS keys</div>
                            <div className="mt-0.5">{data.engine.awsCredentialsSet ? <Pill status="connected" /> : <Pill status="missing" />}</div>
                        </div>
                        <div>
                            <div className="text-xs uppercase tracking-wide text-slate-500">Fleet status</div>
                            <div className="font-mono text-xs text-slate-700 mt-0.5">{data.engine.fleetStatus || 'not_provisioned'}</div>
                        </div>
                        <div>
                            <div className="text-xs uppercase tracking-wide text-slate-500">Fleet size</div>
                            <div className="font-medium text-slate-900 mt-0.5">{data.engine.fleetSize || 0}</div>
                        </div>
                    </div>
                )}
                {data?.counts && (
                    <div className="mt-4 pt-4 border-t border-slate-100 flex gap-6 text-sm">
                        <div><span className="text-slate-500">Rules:</span> <span className="font-medium text-slate-900">{data.counts.rules ?? '—'}</span></div>
                        <div><span className="text-slate-500">Sales records:</span> <span className="font-medium text-slate-900">{data.counts.sales ?? '—'}</span></div>
                    </div>
                )}
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 text-sm font-medium text-slate-700 flex items-center gap-2">
                    <FileText size={14} /> Audit log (last 50)
                </div>
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-left">
                        <tr>
                            <th className="px-3 py-2 w-44">When</th>
                            <th className="px-3 py-2 w-32">Actor</th>
                            <th className="px-3 py-2 w-44">Action</th>
                            <th className="px-3 py-2">Resource</th>
                            <th className="px-3 py-2 w-16">Result</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {loading && !data ? (
                            <tr><td colSpan="5" className="px-3 py-6 text-center text-slate-500">Loading…</td></tr>
                        ) : (data?.recentAuditLog || []).length === 0 ? (
                            <tr><td colSpan="5" className="px-3 py-6 text-center text-slate-500">No audit log entries yet.</td></tr>
                        ) : data.recentAuditLog.map((e) => (
                            <tr key={e._id} className="hover:bg-slate-50">
                                <td className="px-3 py-1.5 text-xs text-slate-500">{new Date(e.createdAt).toLocaleString()}</td>
                                <td className="px-3 py-1.5 text-xs">{e.actor?.username || '—'}</td>
                                <td className="px-3 py-1.5 text-xs font-mono">{e.action}</td>
                                <td className="px-3 py-1.5 text-xs text-slate-500">
                                    {e.resourceType}{e.resourceId ? ` · ${e.resourceId}` : ''}
                                </td>
                                <td className="px-3 py-1.5 text-xs">
                                    <span className={e.success ? 'text-emerald-700' : 'text-rose-700'}>{e.statusCode}</span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const ServiceCard = ({ icon: Icon, label, status, subtitle }) => (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm text-slate-700">
                <Icon size={16} /> {label}
            </div>
            <Pill status={status || 'unknown'} />
        </div>
        {subtitle && <div className="text-xs text-rose-600 mt-2 truncate">{subtitle}</div>}
    </div>
);

export default SystemHealthPage;
