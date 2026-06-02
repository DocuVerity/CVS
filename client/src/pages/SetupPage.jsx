import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Circle, ArrowRight, AlertTriangle, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
    getSetupState, setSetupStep,
    getEngineConfig, switchEngine,
    listRules
} from '../services/api';

/**
 * Setup wizard.
 *
 * Each step has:
 *   - key: matches a key in SetupState.steps
 *   - title, description
 *   - actionLabel + actionPath: where to send the admin to do the work
 *   - autoCheck(): a function that re-derives the step's "done" state from
 *     server data, so checking the wizard always reflects reality even if the
 *     admin did the work somewhere else.
 */
const STEPS = [
    {
        key: 'adminPasswordSet',
        title: 'Admin password set',
        description: 'Admin user is created via npm run seed at install time.',
        actionLabel: null,
        autoCheck: async () => true // if the admin is logged in to see this page, the step is done.
    },
    {
        key: 'engineConfigured',
        title: 'Pick an engine',
        description: 'Bedrock (high cost / high accuracy) or Self-hosted (lower cost / slower / EC2 fleet).',
        actionLabel: 'Open engine settings',
        actionPath: '/admin/engine',
        autoCheck: async () => {
            try {
                const { data } = await getEngineConfig();
                return !!data?.data?.engine;
            } catch { return false; }
        }
    },
    {
        key: 'awsCredentialsSet',
        title: 'Save AWS credentials',
        description: 'Encrypted at rest with PLATFORM_MASTER_KEY. Used by both engines.',
        actionLabel: 'Save credentials',
        actionPath: '/admin/engine',
        autoCheck: async () => {
            try {
                const { data } = await getEngineConfig();
                return !!data?.data?.aws?.hasCredentials;
            } catch { return false; }
        }
    },
    {
        key: 'ec2FleetReady',
        title: 'Provision EC2 fleet (only if Self-hosted)',
        description: 'Skip this step if you chose Bedrock. Otherwise provision the fleet now.',
        actionLabel: 'Open fleet',
        actionPath: '/admin/fleet',
        optional: true,
        autoCheck: async () => {
            try {
                const { data } = await getEngineConfig();
                if (data?.data?.engine !== 'selfhosted') return true;  // step is N/A on Bedrock
                return data?.data?.selfhosted?.fleetStatus === 'ready';
            } catch { return false; }
        }
    },
    {
        key: 'retailMasterUploaded',
        title: 'Upload retail master Excel',
        description: 'Sales records dealers will match against by chassis number.',
        actionLabel: 'Upload data',
        actionPath: '/admin/upload-data',
        autoCheck: async () => false // server-side; persisted into setup state explicitly when import succeeds
    },
    {
        key: 'rulesSeeded',
        title: 'Seed or import rules',
        description: 'Rules editor: import march_26_rules.seed.json, or add rules from scratch.',
        actionLabel: 'Open rules',
        actionPath: '/admin/rules',
        autoCheck: async () => {
            try {
                const { data } = await listRules({ pipeline: 'claims' });
                return (data?.data || []).length > 0;
            } catch { return false; }
        }
    }
];

const SetupPage = () => {
    const [state, setState] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [autoChecks, setAutoChecks] = useState({});
    const [busy, setBusy] = useState(false);
    const navigate = useNavigate();

    const reload = async () => {
        try {
            setLoading(true);
            setError(null);
            try {
                const { data } = await getSetupState();
                setState(data?.data);
            } catch (e) {
                setState({ steps: {}, complete: false });
                setError(`Could not load setup state (${e.response?.status || e.message}). Showing default state.`);
            }
            const results = {};
            for (const s of STEPS) {
                try { results[s.key] = await s.autoCheck(); }
                catch { results[s.key] = false; }
            }
            setAutoChecks(results);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { reload(); }, []);

    const isDone = (key) => {
        if (state?.steps?.[key]) return true;
        return !!autoChecks[key];
    };

    const handleMarkDone = async (key) => {
        try {
            setBusy(true);
            await setSetupStep(key, true);
            toast.success('Step marked complete');
            reload();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed');
        } finally {
            setBusy(false);
        }
    };

    if (loading) return <div className="p-6 text-slate-500">Loading setup status…</div>;

    const completeCount = STEPS.filter((s) => isDone(s.key)).length;
    const overall = completeCount === STEPS.length;

    return (
        <div className="space-y-6 max-w-3xl">
            <div>
                <h1 className="text-2xl font-semibold text-slate-900">Setup</h1>
                <p className="text-sm text-slate-500 mt-1">
                    {completeCount}/{STEPS.length} complete. {overall ? 'Setup is finished — you can use the platform.' : 'Walk through each step to bring this deployment online.'}
                </p>
            </div>

            {error && (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded p-2 flex items-center gap-2">
                    <AlertTriangle size={14} /> {error}
                </div>
            )}

            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                {STEPS.map((s, idx) => {
                    const done = isDone(s.key);
                    return (
                        <div key={s.key} className="p-5 flex items-start gap-4">
                            <div className="mt-0.5 flex-shrink-0">
                                {done ? (
                                    <CheckCircle2 size={22} className="text-emerald-600" />
                                ) : (
                                    <Circle size={22} className="text-slate-300" />
                                )}
                            </div>
                            <div className="flex-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-medium text-slate-400">Step {idx + 1}</span>
                                    {s.optional && <span className="text-[10px] uppercase font-medium text-slate-400 tracking-wide">optional</span>}
                                </div>
                                <div className={`font-medium mt-0.5 ${done ? 'text-slate-900' : 'text-slate-700'}`}>{s.title}</div>
                                <div className="text-sm text-slate-500 mt-1">{s.description}</div>
                                <div className="mt-3 flex items-center gap-2">
                                    {s.actionPath && (
                                        <button
                                            onClick={() => navigate(s.actionPath)}
                                            className="inline-flex items-center gap-1 text-xs px-3 py-1.5 bg-brand-600 text-white rounded hover:bg-brand-700"
                                        >
                                            {s.actionLabel} <ArrowRight size={12} />
                                        </button>
                                    )}
                                    {!done && (
                                        <button
                                            onClick={() => handleMarkDone(s.key)}
                                            disabled={busy}
                                            className="inline-flex items-center gap-1 text-xs px-3 py-1.5 bg-white border border-slate-300 text-slate-600 rounded hover:bg-slate-50 disabled:opacity-50"
                                        >
                                            {busy && <Loader2 size={12} className="animate-spin" />} Mark complete
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="text-xs text-slate-500">
                Overall:{' '}
                <span className={overall ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                    {overall ? 'Complete' : 'Incomplete'}
                </span>
            </div>
        </div>
    );
};

export default SetupPage;
