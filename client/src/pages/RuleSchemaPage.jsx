import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Trash2, Save, Lock, Unlock, RotateCcw, AlertTriangle, Loader2 } from 'lucide-react';
import { getRuleSchema, updateRuleSchema, resetRuleSchema } from '../services/api';

const TABS = [
    { key: 'scope', label: 'Scope Dimensions' },
    { key: 'operators', label: 'Condition Operators' },
    { key: 'decisions', label: 'Decision Types' },
    { key: 'outcomes', label: 'Outcome Sections' }
];

const DATA_TYPES = ['string', 'number', 'date', 'boolean'];
const OUTCOME_TYPES = ['string', 'number', 'boolean', 'date', 'string_array', 'number_map'];
const COLORS = ['emerald', 'amber', 'rose', 'slate', 'lime', 'sky', 'violet', 'orange'];

const RuleSchemaPage = () => {
    const [schema, setSchema] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [tab, setTab] = useState('scope');
    const [dirty, setDirty] = useState(false);

    const load = async () => {
        try {
            setLoading(true);
            const { data } = await getRuleSchema();
            setSchema(data.data);
            setDirty(false);
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to load schema');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const patch = (updater) => {
        setSchema(prev => {
            const next = { ...prev, ...updater(prev) };
            return next;
        });
        setDirty(true);
    };

    const save = async () => {
        if (schema.isFrozen) {
            toast.error('Schema is frozen. Unfreeze first.');
            return;
        }
        setSaving(true);
        try {
            const { data } = await updateRuleSchema({
                scopeDimensions: schema.scopeDimensions,
                conditionOperators: schema.conditionOperators,
                decisionTypes: schema.decisionTypes,
                outcomeSections: schema.outcomeSections,
                conditionLogic: schema.conditionLogic
            });
            setSchema(data.data);
            setDirty(false);
            toast.success('Schema saved');
        } catch (e) {
            toast.error(e.response?.data?.message || 'Save failed');
        } finally {
            setSaving(false);
        }
    };

    const toggleFreeze = async () => {
        try {
            const { data } = await updateRuleSchema({ isFrozen: !schema.isFrozen });
            setSchema(data.data);
            toast.success(data.data.isFrozen ? 'Schema frozen' : 'Schema unfrozen');
        } catch (e) {
            toast.error(e.response?.data?.message || 'Toggle failed');
        }
    };

    const reset = async () => {
        if (!window.confirm('Reset schema to starter defaults? This does not affect existing rules but will replace your current schema.')) return;
        try {
            const { data } = await resetRuleSchema();
            setSchema(data.data);
            setDirty(false);
            toast.success('Reset to starter schema');
        } catch (e) {
            toast.error(e.response?.data?.message || 'Reset failed');
        }
    };

    if (loading) {
        return <div className="flex items-center gap-2 p-8 text-sm text-slate-500"><Loader2 className="animate-spin" size={16} /> Loading schema…</div>;
    }
    if (!schema) return null;

    const frozen = schema.isFrozen;

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Rule Structure</h1>
                    <p className="text-sm text-slate-500 mt-1">Decide what a rule can look like for this brand — which filters, which operators, which decisions, which output sections. Usually set once when the brand is onboarded.</p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={toggleFreeze}
                        className={`inline-flex items-center gap-2 px-3 py-2 text-sm rounded border ${frozen ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                    >
                        {frozen ? <Lock size={14} /> : <Unlock size={14} />} {frozen ? 'Frozen' : 'Editable'}
                    </button>
                    <button
                        onClick={reset}
                        disabled={frozen}
                        className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <RotateCcw size={14} /> Reset to starter
                    </button>
                    <button
                        onClick={save}
                        disabled={frozen || !dirty || saving}
                        className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {saving ? <Loader2 className="animate-spin" size={14} /> : <Save size={14} />} Save schema
                    </button>
                </div>
            </div>

            <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-4 text-sm">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                <div>
                    <div className="font-semibold">One-time brand setup</div>
                    <div>These settings define the shape of every rule you create later. Once set up, they rarely need to change. Editing them after rules exist can break those rules — go slow.</div>
                </div>
            </div>

            <div className="border-b border-slate-200">
                <div className="flex gap-1">
                    {TABS.map(t => (
                        <button
                            key={t.key}
                            onClick={() => setTab(t.key)}
                            className={`px-4 py-2 text-sm border-b-2 -mb-px ${tab === t.key ? 'border-brand-600 text-brand-700 font-medium' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
            </div>

            {tab === 'scope' && <ScopeDimensionsEditor schema={schema} patch={patch} frozen={frozen} />}
            {tab === 'operators' && <OperatorsEditor schema={schema} patch={patch} frozen={frozen} />}
            {tab === 'decisions' && <DecisionsEditor schema={schema} patch={patch} frozen={frozen} />}
            {tab === 'outcomes' && <OutcomesEditor schema={schema} patch={patch} frozen={frozen} />}

            <PreviewPanel schema={schema} />
        </div>
    );
};

// ── Scope Dimensions ─────────────────────────────────────────────────────────
const ScopeDimensionsEditor = ({ schema, patch, frozen }) => {
    const rows = schema.scopeDimensions;
    const setRow = (i, updates) => patch(s => ({
        scopeDimensions: s.scopeDimensions.map((r, idx) => idx === i ? { ...r, ...updates } : r)
    }));
    const add = () => patch(s => ({
        scopeDimensions: [...s.scopeDimensions, { key: '', label: '', dataType: 'string', multiValue: true }]
    }));
    const remove = (i) => patch(s => ({
        scopeDimensions: s.scopeDimensions.filter((_, idx) => idx !== i)
    }));

    return (
        <div className="space-y-3">
            <p className="text-sm text-slate-600">Scope filters a rule down to matching records (e.g. only <code>model = Kushaq</code>). Each dimension is a filter axis.</p>
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                            <th className="p-3 text-left">Key</th>
                            <th className="p-3 text-left">Label</th>
                            <th className="p-3 text-left">Data Type</th>
                            <th className="p-3 text-left">Multi-Value</th>
                            <th className="p-3"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {rows.map((r, i) => (
                            <tr key={i}>
                                <td className="p-2"><input disabled={frozen} className="input w-full font-mono text-xs" value={r.key} onChange={e => setRow(i, { key: e.target.value })} /></td>
                                <td className="p-2"><input disabled={frozen} className="input w-full" value={r.label} onChange={e => setRow(i, { label: e.target.value })} /></td>
                                <td className="p-2">
                                    <select disabled={frozen} className="input w-full" value={r.dataType} onChange={e => setRow(i, { dataType: e.target.value })}>
                                        {DATA_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                                    </select>
                                </td>
                                <td className="p-2 text-center">
                                    <input disabled={frozen} type="checkbox" checked={r.multiValue} onChange={e => setRow(i, { multiValue: e.target.checked })} />
                                </td>
                                <td className="p-2">
                                    <button disabled={frozen} onClick={() => remove(i)} className="text-rose-600 hover:text-rose-800 disabled:opacity-30"><Trash2 size={14} /></button>
                                </td>
                            </tr>
                        ))}
                        {rows.length === 0 && <tr><td colSpan="5" className="p-4 text-center text-slate-400 text-sm">No scope dimensions. Add one to filter rules by attribute.</td></tr>}
                    </tbody>
                </table>
            </div>
            <button onClick={add} disabled={frozen} className="inline-flex items-center gap-1 text-sm text-brand-700 hover:text-brand-900 disabled:opacity-50">
                <Plus size={14} /> Add scope dimension
            </button>
        </div>
    );
};

// ── Operators ────────────────────────────────────────────────────────────────
const OperatorsEditor = ({ schema, patch, frozen }) => {
    const rows = schema.conditionOperators;
    const setRow = (i, updates) => patch(s => ({
        conditionOperators: s.conditionOperators.map((r, idx) => idx === i ? { ...r, ...updates } : r)
    }));

    return (
        <div className="space-y-3">
            <p className="text-sm text-slate-600">Twelve operators are built in. Uncheck any you don't want available in the rules editor. Labels are what the admin sees in dropdowns.</p>
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                            <th className="p-3 text-left">Enabled</th>
                            <th className="p-3 text-left">Key</th>
                            <th className="p-3 text-left">Display Label</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {rows.map((r, i) => (
                            <tr key={r.key}>
                                <td className="p-2 text-center">
                                    <input disabled={frozen} type="checkbox" checked={r.enabled} onChange={e => setRow(i, { enabled: e.target.checked })} />
                                </td>
                                <td className="p-2 font-mono text-xs text-slate-700">{r.key}</td>
                                <td className="p-2"><input disabled={frozen} className="input w-full" value={r.label} onChange={e => setRow(i, { label: e.target.value })} /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="text-xs text-slate-500">Operators are backed by code — new operators can't be added from the UI. To add one, extend <code>server/services/ruleEvaluator.js</code>.</p>
        </div>
    );
};

// ── Decisions ────────────────────────────────────────────────────────────────
const DecisionsEditor = ({ schema, patch, frozen }) => {
    const rows = schema.decisionTypes;
    const setRow = (i, updates) => patch(s => ({
        decisionTypes: s.decisionTypes.map((r, idx) => idx === i ? { ...r, ...updates } : r)
    }));
    const add = () => patch(s => ({
        decisionTypes: [...s.decisionTypes, { key: '', label: '', color: 'slate' }]
    }));
    const remove = (i) => patch(s => ({
        decisionTypes: s.decisionTypes.filter((_, idx) => idx !== i)
    }));

    return (
        <div className="space-y-3">
            <p className="text-sm text-slate-600">Decision types are the possible outcomes of a rule (e.g. approve, hold, reject). Colors drive badge styling in the auditor's review queue.</p>
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                            <th className="p-3 text-left">Key</th>
                            <th className="p-3 text-left">Label</th>
                            <th className="p-3 text-left">Color</th>
                            <th className="p-3"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {rows.map((r, i) => (
                            <tr key={i}>
                                <td className="p-2"><input disabled={frozen} className="input w-full font-mono text-xs" value={r.key} onChange={e => setRow(i, { key: e.target.value })} /></td>
                                <td className="p-2"><input disabled={frozen} className="input w-full" value={r.label} onChange={e => setRow(i, { label: e.target.value })} /></td>
                                <td className="p-2">
                                    <select disabled={frozen} className="input w-full" value={r.color} onChange={e => setRow(i, { color: e.target.value })}>
                                        {COLORS.map(c => <option key={c} value={c}>{c}</option>)}
                                    </select>
                                </td>
                                <td className="p-2">
                                    <button disabled={frozen} onClick={() => remove(i)} className="text-rose-600 hover:text-rose-800 disabled:opacity-30"><Trash2 size={14} /></button>
                                </td>
                            </tr>
                        ))}
                        {rows.length === 0 && <tr><td colSpan="4" className="p-4 text-center text-slate-400 text-sm">No decision types. Add at least one.</td></tr>}
                    </tbody>
                </table>
            </div>
            <button onClick={add} disabled={frozen} className="inline-flex items-center gap-1 text-sm text-brand-700 hover:text-brand-900 disabled:opacity-50">
                <Plus size={14} /> Add decision type
            </button>
        </div>
    );
};

// ── Outcome Sections ─────────────────────────────────────────────────────────
const OutcomesEditor = ({ schema, patch, frozen }) => {
    const rows = schema.outcomeSections;
    const setRow = (i, updates) => patch(s => ({
        outcomeSections: s.outcomeSections.map((r, idx) => idx === i ? { ...r, ...updates } : r)
    }));
    const add = () => patch(s => ({
        outcomeSections: [...s.outcomeSections, { key: '', label: '', type: 'string', description: '' }]
    }));
    const remove = (i) => patch(s => ({
        outcomeSections: s.outcomeSections.filter((_, idx) => idx !== i)
    }));

    return (
        <div className="space-y-3">
            <p className="text-sm text-slate-600">Outcome sections are the fields carried in a rule's result — the payouts, required documents, reason codes. Add sections your bulletins need.</p>
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                            <th className="p-3 text-left">Key</th>
                            <th className="p-3 text-left">Label</th>
                            <th className="p-3 text-left">Type</th>
                            <th className="p-3 text-left">Description</th>
                            <th className="p-3"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {rows.map((r, i) => (
                            <tr key={i}>
                                <td className="p-2"><input disabled={frozen} className="input w-full font-mono text-xs" value={r.key} onChange={e => setRow(i, { key: e.target.value })} /></td>
                                <td className="p-2"><input disabled={frozen} className="input w-full" value={r.label} onChange={e => setRow(i, { label: e.target.value })} /></td>
                                <td className="p-2">
                                    <select disabled={frozen} className="input w-full" value={r.type} onChange={e => setRow(i, { type: e.target.value })}>
                                        {OUTCOME_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                                    </select>
                                </td>
                                <td className="p-2"><input disabled={frozen} className="input w-full" value={r.description || ''} onChange={e => setRow(i, { description: e.target.value })} /></td>
                                <td className="p-2">
                                    <button disabled={frozen} onClick={() => remove(i)} className="text-rose-600 hover:text-rose-800 disabled:opacity-30"><Trash2 size={14} /></button>
                                </td>
                            </tr>
                        ))}
                        {rows.length === 0 && <tr><td colSpan="5" className="p-4 text-center text-slate-400 text-sm">No outcome sections. Add ones like <code>amounts</code>, <code>reasonCode</code>, <code>requiredDocuments</code>.</td></tr>}
                    </tbody>
                </table>
            </div>
            <button onClick={add} disabled={frozen} className="inline-flex items-center gap-1 text-sm text-brand-700 hover:text-brand-900 disabled:opacity-50">
                <Plus size={14} /> Add outcome section
            </button>
        </div>
    );
};

// ── Live Preview ────────────────────────────────────────────────────────────
const PreviewPanel = ({ schema }) => {
    const sample = useMemo(() => {
        const outcome = {};
        for (const s of schema.outcomeSections) {
            outcome[s.key] = s.type === 'number_map' ? { retail: 5000 }
                : s.type === 'string_array' ? []
                : s.type === 'number' ? 0
                : s.type === 'boolean' ? false
                : '';
        }
        const scope = {};
        for (const d of schema.scopeDimensions) {
            scope[d.key] = d.multiValue ? [] : (d.dataType === 'number' ? 0 : '');
        }
        return {
            name: 'sample-rule',
            pipeline: 'claims',
            priority: 100,
            enabled: true,
            scope,
            conditions: [
                { field: 'variant_name', op: schema.conditionOperators.find(o => o.enabled)?.key || 'eq', value: 'example' }
            ],
            outcome: {
                decision: schema.decisionTypes[0]?.key || 'approve',
                ...outcome
            }
        };
    }, [schema]);

    return (
        <div className="mt-6 space-y-2">
            <div className="text-sm font-semibold text-slate-800">Live preview — what a rule would look like</div>
            <pre className="bg-slate-900 text-slate-100 text-xs rounded p-4 overflow-auto max-h-96">{JSON.stringify(sample, null, 2)}</pre>
        </div>
    );
};

export default RuleSchemaPage;
