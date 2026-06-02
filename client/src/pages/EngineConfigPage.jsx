import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
    getEngineConfig,
    updateAwsCredentials,
    validateAwsCredentials,
    switchEngine
} from '../services/api';
import { Cloud, Server, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';

const EngineConfigPage = () => {
    const [cfg, setCfg] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [creds, setCreds] = useState({ accessKeyId: '', secretAccessKey: '', region: 'ap-south-1' });
    const [saving, setSaving] = useState(false);
    const [validating, setValidating] = useState(false);

    const reload = async () => {
        try {
            setLoading(true);
            setError(null);
            const { data } = await getEngineConfig();
            setCfg(data.data);
            if (data.data?.aws?.region) {
                setCreds((c) => ({ ...c, region: data.data.aws.region }));
            }
        } catch (e) {
            setError(e.response?.data?.message || e.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { reload(); }, []);

    const handleSaveCreds = async (e) => {
        e.preventDefault();
        if (!creds.accessKeyId || !creds.secretAccessKey) {
            return toast.error('Both keys are required.');
        }
        try {
            setSaving(true);
            await updateAwsCredentials(creds);
            toast.success('AWS credentials saved (encrypted at rest).');
            setCreds((c) => ({ ...c, accessKeyId: '', secretAccessKey: '' }));
            reload();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Save failed');
        } finally {
            setSaving(false);
        }
    };

    const handleValidate = async () => {
        try {
            setValidating(true);
            const { data } = await validateAwsCredentials();
            toast.success(`Validated. Account: ${data.data.account}`);
            reload();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Validation failed');
        } finally {
            setValidating(false);
        }
    };

    const handleSwitch = async (engine) => {
        if (engine === cfg?.engine) return;
        if (!window.confirm(`Switch active engine to "${engine}"?`)) return;
        try {
            await switchEngine(engine);
            toast.success(`Switched to ${engine}.`);
            reload();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Switch failed');
        }
    };

    if (loading) return <div className="p-6 text-slate-500">Loading engine config…</div>;
    if (error) {
        return (
            <div className="p-6">
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded p-3 flex items-center gap-2">
                    <AlertTriangle size={16} /> {error}
                </div>
            </div>
        );
    }
    if (!cfg) return <div className="p-6 text-rose-600">Could not load engine config.</div>;

    const isBedrock = cfg.engine === 'bedrock';
    const fleetReady = cfg.selfhosted?.fleetStatus === 'ready';
    const hasCreds = !!cfg.aws?.hasCredentials;

    const Card = ({ title, icon: Icon, active, disabled, onSelect, headline, sub, accentClass, children }) => (
        <div
            className={`flex-1 rounded-lg border p-5 bg-white transition ${
                active ? 'border-brand-500 ring-2 ring-brand-100' : 'border-slate-200'
            }`}
        >
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Icon size={20} className={accentClass} />
                    <h3 className="text-base font-semibold text-slate-900">{title}</h3>
                </div>
                {active ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-1 rounded">
                        <CheckCircle2 size={12} /> Active
                    </span>
                ) : (
                    <button
                        disabled={disabled}
                        onClick={onSelect}
                        className={`text-xs font-medium px-3 py-1.5 rounded ${
                            disabled
                                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                : 'bg-brand-600 text-white hover:bg-brand-700'
                        }`}
                    >
                        Switch to this
                    </button>
                )}
            </div>
            <div className="mt-3 text-sm text-slate-600">
                <div className="font-medium text-slate-800">{headline}</div>
                <div className="text-xs text-slate-500 mt-1">{sub}</div>
            </div>
            {children}
        </div>
    );

    return (
        <div className="space-y-6 max-w-5xl">
            <div>
                <h1 className="text-2xl font-semibold text-slate-900">Engine</h1>
                <p className="text-sm text-slate-500 mt-1">
                    Choose how the platform extracts data from uploaded PDFs. The choice is enforced at job dispatch time.
                </p>
            </div>

            <div className="flex flex-col md:flex-row gap-4">
                <Card
                    title="Bedrock"
                    icon={Cloud}
                    accentClass="text-brand-600"
                    active={isBedrock}
                    disabled={!hasCreds}
                    onSelect={() => handleSwitch('bedrock')}
                    headline="Higher cost · Higher accuracy · No infra to operate"
                    sub="Each PDF goes to AWS Bedrock Claude in one call. Token cost is meaningful but accuracy is the highest available."
                >
                    <div className="mt-4 text-xs text-slate-500 space-y-1">
                        <div>Text model: <span className="font-mono text-slate-700">{cfg.bedrock?.textModelId}</span></div>
                        <div>Vision model: <span className="font-mono text-slate-700">{cfg.bedrock?.visionModelId}</span></div>
                    </div>
                </Card>

                <Card
                    title="Self-hosted"
                    icon={Server}
                    accentClass="text-amber-600"
                    active={!isBedrock}
                    disabled={!fleetReady}
                    onSelect={() => handleSwitch('selfhosted')}
                    headline="Lower cost · Slower · Less accurate · You operate an EC2 fleet"
                    sub="PaddleOCR on EC2 for text + Bedrock Vision for stamp/signature. Cheaper per PDF; you provision and pay for the fleet."
                >
                    <div className="mt-4 text-xs text-slate-500 space-y-1">
                        <div>Fleet status:
                            <span
                                className={`ml-1 px-2 py-0.5 rounded text-[10px] font-medium uppercase ${
                                    fleetReady
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : cfg.selfhosted?.fleetStatus === 'failed'
                                            ? 'bg-rose-100 text-rose-700'
                                            : 'bg-slate-100 text-slate-600'
                                }`}
                            >{cfg.selfhosted?.fleetStatus || 'not_provisioned'}</span>
                        </div>
                        <div>Fleet size: {cfg.selfhosted?.fleetSize || 0} × {cfg.selfhosted?.instanceType}</div>
                        {!fleetReady && (
                            <div className="text-amber-700 mt-2 flex items-center gap-1">
                                <AlertTriangle size={12} /> Provision the fleet (Phase 4) before switching here.
                            </div>
                        )}
                    </div>
                </Card>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h3 className="text-base font-semibold text-slate-900">AWS credentials</h3>
                <p className="text-sm text-slate-500 mt-1">
                    Used by both engines. Stored AES-256-GCM encrypted; never persisted in plaintext.
                    {hasCreds && cfg.aws.lastValidatedAt && (
                        <> Last validated <span className="font-medium text-slate-700">{new Date(cfg.aws.lastValidatedAt).toLocaleString()}</span>.</>
                    )}
                </p>

                <form onSubmit={handleSaveCreds} className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Access Key ID</label>
                        <input
                            type="text"
                            value={creds.accessKeyId}
                            onChange={(e) => setCreds({ ...creds, accessKeyId: e.target.value })}
                            placeholder={hasCreds ? '•••••••••••••• (saved)' : 'AKIA…'}
                            className="w-full px-3 py-2 border border-slate-300 rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Secret Access Key</label>
                        <input
                            type="password"
                            value={creds.secretAccessKey}
                            onChange={(e) => setCreds({ ...creds, secretAccessKey: e.target.value })}
                            placeholder={hasCreds ? '•••••••••••••• (saved)' : 'wJal…'}
                            className="w-full px-3 py-2 border border-slate-300 rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Region</label>
                        <input
                            type="text"
                            value={creds.region}
                            onChange={(e) => setCreds({ ...creds, region: e.target.value })}
                            className="w-full px-3 py-2 border border-slate-300 rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                    </div>
                    <div className="flex items-end gap-2">
                        <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:bg-slate-300"
                        >
                            {saving && <Loader2 size={14} className="animate-spin" />} Save credentials
                        </button>
                        <button
                            type="button"
                            disabled={!hasCreds || validating}
                            onClick={handleValidate}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-sm rounded hover:bg-slate-50 disabled:opacity-50"
                        >
                            {validating && <Loader2 size={14} className="animate-spin" />} Validate
                        </button>
                    </div>
                </form>
                {cfg.aws.lastValidationError && (
                    <div className="mt-3 text-xs text-rose-700">Last error: {cfg.aws.lastValidationError}</div>
                )}
            </div>
        </div>
    );
};

export default EngineConfigPage;
