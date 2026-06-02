import React, { useState } from 'react';
import toast from 'react-hot-toast';
import axios from 'axios';
import { Play, Upload, Download, Loader2, ClipboardCheck } from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const tabBtn = (active) =>
    `px-3 py-2 text-sm border-b-2 -mb-px ${active ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`;

const QAPage = () => {
    const [tab, setTab] = useState('brute-force');
    return (
        <div className="space-y-5">
            <div>
                <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
                    <ClipboardCheck size={22} /> QA
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                    Spot-check rule changes and audit data quality before they affect production runs.
                </p>
            </div>

            <div className="flex gap-1 border-b border-slate-200">
                <button onClick={() => setTab('brute-force')} className={tabBtn(tab === 'brute-force')}>Brute Force</button>
                <button onClick={() => setTab('sample-testing')} className={tabBtn(tab === 'sample-testing')}>Sample Testing</button>
            </div>

            {tab === 'brute-force' && <BruteForceTab />}
            {tab === 'sample-testing' && <SampleTestingTab />}
        </div>
    );
};

const BruteForceTab = () => {
    const [running, setRunning] = useState(false);
    const [result, setResult] = useState(null);
    const [limit, setLimit] = useState(500);

    const handleRun = async () => {
        try {
            setRunning(true);
            const token = localStorage.getItem('token');
            const { data } = await axios.post(`${API_URL}/qa/brute-force?limit=${limit}`, {}, {
                headers: { Authorization: `Bearer ${token}` }
            });
            setResult(data.data);
            toast.success(`Evaluated ${data.data.evaluated} records`);
        } catch (e) {
            toast.error(e.response?.data?.message || e.message);
        } finally {
            setRunning(false);
        }
    };

    return (
        <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h3 className="text-sm font-semibold text-slate-900 mb-1">Re-run rules across the dataset</h3>
                <p className="text-sm text-slate-500 mb-4">
                    Read-only. Walks every sales record (up to your limit) and prints the decision the current rule set would produce.
                    Useful for previewing the impact of a rule change before it lands on new uploads.
                </p>
                <div className="flex items-center gap-2">
                    <label className="text-xs font-medium text-slate-600">Limit:</label>
                    <input
                        type="number"
                        value={limit}
                        onChange={(e) => setLimit(Number(e.target.value))}
                        className="w-24 px-2 py-1 border border-slate-300 rounded text-sm font-mono"
                    />
                    <button
                        disabled={running}
                        onClick={handleRun}
                        className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:bg-slate-300"
                    >
                        {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Run brute force
                    </button>
                </div>
            </div>

            {result && (
                <div className="space-y-3">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {Object.entries(result.summary || {}).map(([k, v]) => (
                            <div key={k} className="bg-white border border-slate-200 rounded p-3">
                                <div className="text-xs uppercase tracking-wide text-slate-500">{k}</div>
                                <div className="text-2xl font-semibold text-slate-900 mt-1">{v}</div>
                            </div>
                        ))}
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 text-slate-600 text-left">
                                <tr>
                                    <th className="px-3 py-2">Chassis</th>
                                    <th className="px-3 py-2">Customer</th>
                                    <th className="px-3 py-2">Dealer</th>
                                    <th className="px-3 py-2">Model</th>
                                    <th className="px-3 py-2 w-28">Decision</th>
                                    <th className="px-3 py-2">Matched rule</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {(result.rows || []).slice(0, 200).map((r) => (
                                    <tr key={r._id} className="hover:bg-slate-50">
                                        <td className="px-3 py-1.5 font-mono text-xs">{r.chasisNumber}</td>
                                        <td className="px-3 py-1.5">{r.customerName || '—'}</td>
                                        <td className="px-3 py-1.5">{r.dealerName || '—'}</td>
                                        <td className="px-3 py-1.5">{r.model || '—'}</td>
                                        <td className="px-3 py-1.5">
                                            <span className={`text-xs px-2 py-0.5 rounded ${
                                                r.decision === 'approve' ? 'bg-emerald-100 text-emerald-700' :
                                                r.decision === 'reject' ? 'bg-rose-100 text-rose-700' :
                                                r.decision === 'hold' ? 'bg-amber-100 text-amber-700' :
                                                'bg-slate-100 text-slate-700'
                                            }`}>{r.decision}</span>
                                        </td>
                                        <td className="px-3 py-1.5 text-slate-500 text-xs">{r.matchedRule || '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {result.rows && result.rows.length > 200 && (
                            <div className="px-3 py-2 text-xs text-slate-400 border-t border-slate-100">
                                Showing first 200 of {result.rows.length} rows.
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

const SampleTestingTab = () => {
    const [file, setFile] = useState(null);
    const [n, setN] = useState(10);
    const [running, setRunning] = useState(false);
    const [result, setResult] = useState(null);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!file) return toast.error('Pick an .xlsx file first.');
        try {
            setRunning(true);
            const fd = new FormData();
            fd.append('file', file);
            fd.append('n', String(n));
            const token = localStorage.getItem('token');
            const { data } = await axios.post(`${API_URL}/qa/sample-test`, fd, {
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' }
            });
            setResult(data.data);
            toast.success(`Sampled ${n} rows`);
        } catch (err) {
            toast.error(err.response?.data?.message || err.message);
        } finally {
            setRunning(false);
        }
    };

    return (
        <div className="space-y-4">
            <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Random sample</h3>
                <p className="text-sm text-slate-500">
                    Upload a payout Excel and grab N random rows. Use this for spot-audits.
                </p>
                <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 text-sm rounded hover:bg-slate-50 cursor-pointer">
                        <Upload size={14} /> {file?.name || 'Choose .xlsx'}
                        <input type="file" accept=".xlsx" className="hidden" onChange={(e) => setFile(e.target.files?.[0])} />
                    </label>
                    <label className="text-xs font-medium text-slate-600">N:</label>
                    <input
                        type="number"
                        value={n}
                        onChange={(e) => setN(Number(e.target.value))}
                        className="w-24 px-2 py-1 border border-slate-300 rounded text-sm font-mono"
                    />
                    <button
                        type="submit"
                        disabled={running || !file}
                        className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:bg-slate-300"
                    >
                        {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Generate sample
                    </button>
                </div>
            </form>

            {result && (
                <div className="space-y-2">
                    {result.downloadPath && (
                        <a
                            href={`${API_URL}/qa/download/${result.downloadPath}`}
                            className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 text-sm rounded hover:bg-slate-50"
                        >
                            <Download size={14} /> Download {result.downloadPath}
                        </a>
                    )}
                    {result.preview && result.preview.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead className="bg-slate-50 text-slate-600 text-left">
                                    <tr>
                                        {Object.keys(result.preview[0]).map((k) => (
                                            <th key={k} className="px-2 py-1.5 whitespace-nowrap">{k}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {result.preview.map((row, i) => (
                                        <tr key={i} className="hover:bg-slate-50">
                                            {Object.values(row).map((v, j) => (
                                                <td key={j} className="px-2 py-1.5 whitespace-nowrap">{v == null ? '—' : String(v)}</td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default QAPage;
