import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Server, Loader2, RefreshCcw, Play, Trash2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getFleet, listEc2Jobs, startProvision, startDecommission } from '../services/api';

const STATUS_PILLS = {
    not_provisioned: 'bg-slate-100 text-slate-600',
    provisioning: 'bg-amber-100 text-amber-700',
    code_push: 'bg-amber-100 text-amber-700',
    smoke_test: 'bg-amber-100 text-amber-700',
    ready: 'bg-emerald-100 text-emerald-700',
    failed: 'bg-rose-100 text-rose-700'
};

const Ec2FleetPage = () => {
    const [fleet, setFleet] = useState(null);
    const [jobs, setJobs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showProvision, setShowProvision] = useState(false);
    const [busy, setBusy] = useState(false);
    const [form, setForm] = useState({ fleetSize: 1, instanceType: 't3.medium', region: 'ap-south-1' });

    const reload = async () => {
        try {
            setLoading(true);
            const [{ data: f }, { data: j }] = await Promise.all([getFleet(), listEc2Jobs()]);
            setFleet(f.data);
            setJobs(j.data || []);
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to load fleet');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        reload();
        const id = setInterval(reload, 8000); // poll every 8s while page is open
        return () => clearInterval(id);
    }, []);

    const handleProvision = async () => {
        try {
            setBusy(true);
            await startProvision(form);
            toast.success('Provisioning started');
            setShowProvision(false);
            reload();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Provision failed');
        } finally {
            setBusy(false);
        }
    };

    const handleDecommission = async () => {
        if (!window.confirm('Shut down all servers? This will delete the running server instances, queues, and access role.')) return;
        try {
            setBusy(true);
            await startDecommission();
            toast.success('Decommission started');
            reload();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Decommission failed');
        } finally {
            setBusy(false);
        }
    };

    const status = fleet?.fleetStatus || 'not_provisioned';
    const isReady = status === 'ready';
    const isInflight = ['provisioning', 'code_push', 'smoke_test'].includes(status);

    return (
        <div className="space-y-5 max-w-5xl">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
                        <Server size={22} /> Servers (Self-hosted mode)
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Creates and manages the servers used by the self-hosted AI mode. You don't need this if you're using the Bedrock AI (cloud) mode.
                    </p>
                </div>
                <button
                    onClick={reload}
                    className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 text-sm rounded hover:bg-slate-50"
                >
                    <RefreshCcw size={14} /> Refresh
                </button>
            </div>

            {/* Status card */}
            <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="flex items-center justify-between mb-3">
                    <div>
                        <div className="text-xs uppercase tracking-wide text-slate-500">Status</div>
                        <div className="mt-1 flex items-center gap-2">
                            <span className={`px-2 py-0.5 text-xs font-medium uppercase rounded ${STATUS_PILLS[status] || 'bg-slate-100 text-slate-600'}`}>
                                {status}
                            </span>
                            {isReady && <CheckCircle2 size={14} className="text-emerald-600" />}
                            {isInflight && <Loader2 size={14} className="animate-spin text-amber-600" />}
                            {status === 'failed' && <AlertTriangle size={14} className="text-rose-600" />}
                        </div>
                    </div>
                    <div className="text-right text-xs text-slate-500">
                        {fleet?.fleetSize || 0} × {fleet?.instanceType || '—'} in {fleet?.region || '—'}
                        {fleet?.lastSmokeTestAt && (
                            <div>Last smoke: {new Date(fleet.lastSmokeTestAt).toLocaleString()}</div>
                        )}
                    </div>
                </div>

                {fleet?.lastSmokeTestError && (
                    <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded p-2 mb-3">
                        Last error: {fleet.lastSmokeTestError}
                    </div>
                )}

                <div className="flex items-center gap-2">
                    <button
                        disabled={busy || isInflight}
                        onClick={() => setShowProvision(true)}
                        className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:bg-slate-300"
                    >
                        <Play size={14} /> Start servers
                    </button>
                    <button
                        disabled={busy || status === 'not_provisioned'}
                        onClick={handleDecommission}
                        className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-rose-300 text-rose-700 text-sm rounded hover:bg-rose-50 disabled:opacity-50"
                    >
                        <Trash2 size={14} /> Shut down servers
                    </button>
                </div>
            </div>

            {/* Instances */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 text-sm font-medium text-slate-700">Instances</div>
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-left">
                        <tr>
                            <th className="px-4 py-2">Instance ID</th>
                            <th className="px-4 py-2 w-28">State</th>
                            <th className="px-4 py-2 w-48">Last heartbeat</th>
                            <th className="px-4 py-2 w-20">Stale?</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {loading ? (
                            <tr><td colSpan="4" className="px-4 py-6 text-center text-slate-500">Loading…</td></tr>
                        ) : (fleet?.instances || []).length === 0 ? (
                            <tr><td colSpan="4" className="px-4 py-6 text-center text-slate-500">No servers running yet. Click "Start servers" to launch them.</td></tr>
                        ) : fleet.instances.map((it) => (
                            <tr key={it.instanceId} className={it.stale ? 'bg-rose-50/40' : 'hover:bg-slate-50'}>
                                <td className="px-4 py-2 font-mono text-xs">{it.instanceId}</td>
                                <td className="px-4 py-2 text-slate-700">{it.state}</td>
                                <td className="px-4 py-2 text-slate-500 text-xs">{it.lastHeartbeat ? new Date(it.lastHeartbeat).toLocaleString() : '—'}</td>
                                <td className="px-4 py-2">
                                    {it.stale ? <span className="text-rose-700 text-xs font-medium">stale</span> : <span className="text-emerald-700 text-xs">ok</span>}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {/* Recent jobs */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 text-sm font-medium text-slate-700">Recent provisioning runs</div>
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-left">
                        <tr>
                            <th className="px-4 py-2">When</th>
                            <th className="px-4 py-2 w-28">Action</th>
                            <th className="px-4 py-2 w-32">Status</th>
                            <th className="px-4 py-2">Last event</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {jobs.length === 0 ? (
                            <tr><td colSpan="4" className="px-4 py-6 text-center text-slate-500">No runs yet.</td></tr>
                        ) : jobs.map((j) => (
                            <tr key={j._id} className="hover:bg-slate-50">
                                <td className="px-4 py-2 text-slate-500 text-xs">{new Date(j.createdAt).toLocaleString()}</td>
                                <td className="px-4 py-2 text-slate-700">{j.action}</td>
                                <td className="px-4 py-2">
                                    <span className={`px-2 py-0.5 text-xs font-medium uppercase rounded ${STATUS_PILLS[j.status] || 'bg-slate-100 text-slate-600'}`}>
                                        {j.status}
                                    </span>
                                </td>
                                <td className="px-4 py-2 text-slate-500 text-xs truncate max-w-[400px]">
                                    {(j.events && j.events[j.events.length - 1]?.message) || '—'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {showProvision && (
                <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
                    <div className="bg-white p-6 rounded-lg shadow-lg w-full max-w-sm space-y-4">
                        <h2 className="text-lg font-semibold text-slate-900">Start servers</h2>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Fleet size</label>
                            <input type="number" min="1" max="10" value={form.fleetSize}
                                onChange={(e) => setForm({ ...form, fleetSize: Number(e.target.value) })}
                                className="w-full px-3 py-2 border border-slate-300 rounded text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Instance type</label>
                            <input type="text" value={form.instanceType}
                                onChange={(e) => setForm({ ...form, instanceType: e.target.value })}
                                className="w-full px-3 py-2 border border-slate-300 rounded text-sm font-mono" />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Region</label>
                            <input type="text" value={form.region}
                                onChange={(e) => setForm({ ...form, region: e.target.value })}
                                className="w-full px-3 py-2 border border-slate-300 rounded text-sm font-mono" />
                        </div>
                        <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2 flex items-start gap-2">
                            <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                            <span>This calls Terraform apply on AWS. Stock Ubuntu 22.04 boot + Paddle install takes 10–15 min on first run.</span>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <button onClick={() => setShowProvision(false)} className="px-3 py-2 text-sm text-slate-600 hover:text-slate-900">Cancel</button>
                            <button onClick={handleProvision} disabled={busy}
                                className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:bg-slate-300">
                                {busy && <Loader2 size={14} className="animate-spin" />} Start
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Ec2FleetPage;
