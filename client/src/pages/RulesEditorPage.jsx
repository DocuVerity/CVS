import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
    listRules, deleteRule, createRule, updateRule, reorderRules, testRules, importRules,
    listFieldDefs, createFieldDef, deleteFieldDef,
    getTaxonomy, updateTaxonomy
} from '../services/api';
import {
    Plus, Trash2, Edit, ChevronUp, ChevronDown, Play, Upload, Download,
    AlertTriangle, FileText, ListChecks, Tag, Loader2
} from 'lucide-react';

const OPS = ['eq', 'neq', 'in', 'nin', 'gte', 'lte', 'gt', 'lt', 'regex', 'exists', 'between'];
const DECISIONS = ['approve', 'hold', 'reject', 'manual_review'];
const PIPELINES = ['claims', 'rto'];

const emptyRule = (pipeline = 'claims') => ({
    name: '',
    pipeline,
    enabled: true,
    priority: 100,
    scope: { model: [], modelYear: [], vehicleYear: [], channel: [], segment: [] },
    conditions: [],
    outcome: { decision: 'approve', reasonCode: '', message: '', amounts: {}, logic: {} },
    effectiveFrom: '',
    effectiveTo: ''
});

// ───── Rules sub-tab ─────────────────────────────────────────────────────────
const RulesTab = ({ pipeline, fieldDefs }) => {
    const [rules, setRules] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(null);
    const [testOpen, setTestOpen] = useState(false);

    const reload = async () => {
        try {
            setLoading(true);
            const { data } = await listRules({ pipeline });
            setRules(data.data || []);
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to load rules');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { reload(); }, [pipeline]);

    const move = async (idx, dir) => {
        const next = [...rules];
        const j = idx + dir;
        if (j < 0 || j >= next.length) return;
        [next[idx], next[j]] = [next[j], next[idx]];
        next.forEach((r, i) => { r.priority = (i + 1) * 10; });
        setRules(next);
        try {
            await reorderRules(next.map((r) => ({ id: r._id, priority: r.priority })));
        } catch (e) {
            toast.error('Reorder failed');
            reload();
        }
    };

    const handleDelete = async (rule) => {
        if (!window.confirm(`Delete rule "${rule.name}"?`)) return;
        try {
            await deleteRule(rule._id);
            toast.success('Rule deleted');
            reload();
        } catch (e) {
            toast.error('Delete failed');
        }
    };

    const handleImport = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const replace = window.confirm('Replace existing rules with the imported file? (Cancel = append)');
            await importRules(Array.isArray(parsed) ? parsed : parsed.rules, replace);
            toast.success('Import complete');
            reload();
        } catch (err) {
            toast.error(`Import failed: ${err.message}`);
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-2">
                <button
                    onClick={() => setEditing(emptyRule(pipeline))}
                    className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700"
                >
                    <Plus size={14} /> Add rule
                </button>
                <button
                    onClick={() => setTestOpen(true)}
                    className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 text-sm rounded hover:bg-slate-50"
                >
                    <Play size={14} /> Test sandbox
                </button>
                <label className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 text-sm rounded hover:bg-slate-50 cursor-pointer">
                    <Upload size={14} /> Import JSON
                    <input type="file" accept="application/json" className="hidden" onChange={handleImport} />
                </label>
                <a
                    href="/api/rules/export"
                    className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 text-sm rounded hover:bg-slate-50"
                >
                    <Download size={14} /> Export
                </a>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-left">
                        <tr>
                            <th className="px-3 py-2 w-10"></th>
                            <th className="px-3 py-2 w-16">Priority</th>
                            <th className="px-3 py-2">Name</th>
                            <th className="px-3 py-2 w-28">Decision</th>
                            <th className="px-3 py-2 w-20">Enabled</th>
                            <th className="px-3 py-2 w-32 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {loading ? (
                            <tr><td colSpan="6" className="px-3 py-6 text-center text-slate-500">Loading…</td></tr>
                        ) : rules.length === 0 ? (
                            <tr><td colSpan="6" className="px-3 py-6 text-center text-slate-500">No rules in this pipeline yet.</td></tr>
                        ) : rules.map((r, idx) => (
                            <tr key={r._id} className="hover:bg-slate-50">
                                <td className="px-3 py-2 text-slate-400">
                                    <div className="flex flex-col">
                                        <button onClick={() => move(idx, -1)} className="hover:text-slate-700"><ChevronUp size={14} /></button>
                                        <button onClick={() => move(idx, 1)} className="hover:text-slate-700"><ChevronDown size={14} /></button>
                                    </div>
                                </td>
                                <td className="px-3 py-2 font-mono text-xs text-slate-500">{r.priority}</td>
                                <td className="px-3 py-2">
                                    <div className="font-medium text-slate-900">{r.name}</div>
                                    {r.ruleId && <div className="text-xs text-slate-400 font-mono truncate max-w-[400px]">{r.ruleId}</div>}
                                </td>
                                <td className="px-3 py-2">
                                    <span className={`text-xs px-2 py-0.5 rounded ${
                                        r.outcome?.decision === 'approve' ? 'bg-emerald-100 text-emerald-700' :
                                        r.outcome?.decision === 'reject' ? 'bg-rose-100 text-rose-700' :
                                        r.outcome?.decision === 'hold' ? 'bg-amber-100 text-amber-700' :
                                        'bg-slate-100 text-slate-700'
                                    }`}>{r.outcome?.decision}</span>
                                </td>
                                <td className="px-3 py-2">
                                    <span className={`text-xs ${r.enabled ? 'text-emerald-700' : 'text-slate-400'}`}>
                                        {r.enabled ? 'on' : 'off'}
                                    </span>
                                </td>
                                <td className="px-3 py-2 text-right">
                                    <button onClick={() => setEditing(r)} className="text-slate-600 hover:text-slate-900 mr-2"><Edit size={14} /></button>
                                    <button onClick={() => handleDelete(r)} className="text-rose-600 hover:text-rose-700"><Trash2 size={14} /></button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {editing && (
                <RuleEditor
                    rule={editing}
                    fieldDefs={fieldDefs}
                    onClose={() => setEditing(null)}
                    onSaved={() => { setEditing(null); reload(); }}
                />
            )}
            {testOpen && <TestSandbox pipeline={pipeline} onClose={() => setTestOpen(false)} />}
        </div>
    );
};

// ───── Rule editor modal ─────────────────────────────────────────────────────
const RuleEditor = ({ rule, fieldDefs, onClose, onSaved }) => {
    const [form, setForm] = useState(rule);
    const [saving, setSaving] = useState(false);
    const isNew = !form._id;

    const setField = (path, value) => {
        const next = JSON.parse(JSON.stringify(form));
        const keys = path.split('.');
        let target = next;
        for (let i = 0; i < keys.length - 1; i++) target = target[keys[i]] = target[keys[i]] || {};
        target[keys[keys.length - 1]] = value;
        setForm(next);
    };

    const addCondition = () => {
        const conditions = [...(form.conditions || []), { field: fieldDefs[0]?.key || '', op: 'eq', value: '' }];
        setForm({ ...form, conditions });
    };
    const removeCondition = (idx) => {
        const conditions = [...(form.conditions || [])];
        conditions.splice(idx, 1);
        setForm({ ...form, conditions });
    };
    const updateCondition = (idx, patch) => {
        const conditions = [...(form.conditions || [])];
        conditions[idx] = { ...conditions[idx], ...patch };
        setForm({ ...form, conditions });
    };

    const handleSave = async () => {
        if (!form.name) return toast.error('Name is required.');
        try {
            setSaving(true);
            if (isNew) {
                await createRule(form);
                toast.success('Rule created');
            } else {
                await updateRule(form._id, form);
                toast.success('Rule updated');
            }
            onSaved();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Save failed');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shadow-lg w-full max-w-3xl max-h-[90vh] overflow-y-auto">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-slate-900">{isNew ? 'Add rule' : 'Edit rule'}</h2>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-2xl leading-none">×</button>
                </div>
                <div className="px-6 py-5 space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Field label="Name">
                            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                        </Field>
                        <Field label="Rule ID (optional)">
                            <input className="input" value={form.ruleId || ''} onChange={(e) => setForm({ ...form, ruleId: e.target.value })} />
                        </Field>
                        <Field label="Pipeline">
                            <select className="input" value={form.pipeline} onChange={(e) => setForm({ ...form, pipeline: e.target.value })}>
                                {PIPELINES.map((p) => <option key={p} value={p}>{p}</option>)}
                            </select>
                        </Field>
                        <Field label="Priority (lower runs first)">
                            <input className="input" type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })} />
                        </Field>
                        <Field label="Effective from">
                            <input className="input" placeholder="DD-MM-YYYY" value={form.effectiveFrom || ''} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
                        </Field>
                        <Field label="Effective to">
                            <input className="input" placeholder="DD-MM-YYYY" value={form.effectiveTo || ''} onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })} />
                        </Field>
                    </div>

                    <div>
                        <h3 className="text-sm font-medium text-slate-700 mb-2">Scope</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {['model', 'modelYear', 'vehicleYear', 'channel', 'segment'].map((k) => (
                                <Field key={k} label={k}>
                                    <input
                                        className="input"
                                        placeholder="comma-separated, blank = any"
                                        value={(form.scope?.[k] || []).join(', ')}
                                        onChange={(e) => setField(`scope.${k}`, e.target.value.split(',').map((s) => s.trim()).filter(Boolean))}
                                    />
                                </Field>
                            ))}
                        </div>
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <h3 className="text-sm font-medium text-slate-700">Conditions (AND-joined)</h3>
                            <button onClick={addCondition} className="text-xs text-brand-600 hover:text-brand-700 inline-flex items-center gap-1">
                                <Plus size={12} /> Add condition
                            </button>
                        </div>
                        <div className="space-y-2">
                            {(form.conditions || []).length === 0 && (
                                <div className="text-xs text-slate-400">No conditions — rule matches whenever scope matches.</div>
                            )}
                            {(form.conditions || []).map((c, idx) => (
                                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                                    <select
                                        className="input col-span-5 text-sm"
                                        value={c.field}
                                        onChange={(e) => updateCondition(idx, { field: e.target.value })}
                                    >
                                        {fieldDefs.length === 0 && <option value="">(no field definitions yet)</option>}
                                        {fieldDefs.map((f) => <option key={f.key} value={f.key}>{f.label} ({f.key})</option>)}
                                    </select>
                                    <select
                                        className="input col-span-2 text-sm"
                                        value={c.op}
                                        onChange={(e) => updateCondition(idx, { op: e.target.value })}
                                    >
                                        {OPS.map((op) => <option key={op} value={op}>{op}</option>)}
                                    </select>
                                    <input
                                        className="input col-span-4 text-sm"
                                        value={typeof c.value === 'object' ? JSON.stringify(c.value) : (c.value ?? '')}
                                        onChange={(e) => updateCondition(idx, { value: e.target.value })}
                                    />
                                    <button onClick={() => removeCondition(idx)} className="col-span-1 text-rose-600 hover:text-rose-700">
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <h3 className="text-sm font-medium text-slate-700 mb-2">Outcome</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <Field label="Decision">
                                <select className="input" value={form.outcome.decision} onChange={(e) => setField('outcome.decision', e.target.value)}>
                                    {DECISIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                                </select>
                            </Field>
                            <Field label="Reason code">
                                <input className="input" value={form.outcome.reasonCode || ''} onChange={(e) => setField('outcome.reasonCode', e.target.value)} />
                            </Field>
                            <div className="md:col-span-2">
                                <Field label="Message">
                                    <textarea className="input" rows={2} value={form.outcome.message || ''} onChange={(e) => setField('outcome.message', e.target.value)} />
                                </Field>
                            </div>
                            <div className="md:col-span-2">
                                <Field label='Amounts (JSON: { "retail": 5000, "loyalty": 3000 })'>
                                    <textarea
                                        className="input font-mono text-xs"
                                        rows={3}
                                        value={JSON.stringify(form.outcome.amounts || {}, null, 2)}
                                        onChange={(e) => {
                                            try { setField('outcome.amounts', JSON.parse(e.target.value || '{}')); } catch { /* keep */ }
                                        }}
                                    />
                                </Field>
                            </div>
                        </div>
                        <div className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                            <input
                                id="enabled"
                                type="checkbox"
                                checked={!!form.enabled}
                                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                            />
                            <label htmlFor="enabled">Enabled</label>
                        </div>
                    </div>
                </div>
                <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2">
                    <button onClick={onClose} className="px-3 py-2 text-sm text-slate-600 hover:text-slate-900">Cancel</button>
                    <button
                        onClick={handleSave}
                        disabled={saving}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:bg-slate-300"
                    >
                        {saving && <Loader2 size={14} className="animate-spin" />} Save
                    </button>
                </div>
            </div>
        </div>
    );
};

const Field = ({ label, children }) => (
    <label className="block">
        <div className="text-xs font-medium text-slate-600 mb-1">{label}</div>
        {children}
    </label>
);

// ───── Test sandbox modal ────────────────────────────────────────────────────
const TestSandbox = ({ pipeline, onClose }) => {
    const [extractedFields, setExtractedFields] = useState('{\n  "vin_extracted": "MEXBPCPB8TG014163"\n}');
    const [record, setRecord] = useState('{\n  "model": "NEWKUSHAQ",\n  "vehicleYear": "VY26",\n  "modelYear": "MY26"\n}');
    const [lotType, setLotType] = useState('first');
    const [result, setResult] = useState(null);
    const [running, setRunning] = useState(false);

    const handleRun = async () => {
        try {
            setRunning(true);
            const payload = {
                pipeline,
                lotType,
                extractedFields: JSON.parse(extractedFields),
                record: JSON.parse(record)
            };
            const { data } = await testRules(payload);
            setResult(data.data);
        } catch (e) {
            toast.error(e.response?.data?.message || e.message);
        } finally {
            setRunning(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shadow-lg w-full max-w-3xl max-h-[90vh] overflow-y-auto">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-slate-900">Test rules — sandbox</h2>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-2xl leading-none">×</button>
                </div>
                <div className="px-6 py-5 space-y-4">
                    <Field label="Lot type">
                        <select className="input" value={lotType} onChange={(e) => setLotType(e.target.value)}>
                            <option value="first">first</option>
                            <option value="final">final</option>
                        </select>
                    </Field>
                    <Field label="Record (model / years / etc.)">
                        <textarea className="input font-mono text-xs" rows={6} value={record} onChange={(e) => setRecord(e.target.value)} />
                    </Field>
                    <Field label="Extracted fields">
                        <textarea className="input font-mono text-xs" rows={6} value={extractedFields} onChange={(e) => setExtractedFields(e.target.value)} />
                    </Field>
                    <button onClick={handleRun} disabled={running} className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:bg-slate-300">
                        {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Run
                    </button>
                    {result && (
                        <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs">
                            <div className="font-medium text-slate-700 mb-2">Decision: <span className={`text-sm ${
                                result.decision === 'approve' ? 'text-emerald-700' :
                                result.decision === 'reject' ? 'text-rose-700' :
                                result.decision === 'hold' ? 'text-amber-700' : 'text-slate-700'
                            }`}>{result.decision}</span></div>
                            <pre className="font-mono text-[11px] whitespace-pre-wrap">{JSON.stringify(result, null, 2)}</pre>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

// ───── Field Definitions sub-tab ─────────────────────────────────────────────
const FieldDefsTab = ({ defs, reload }) => {
    const [form, setForm] = useState({ key: '', label: '', dataType: 'string', group: '' });
    const [saving, setSaving] = useState(false);

    const handleAdd = async (e) => {
        e.preventDefault();
        try {
            setSaving(true);
            await createFieldDef(form);
            toast.success(`Field "${form.key}" added`);
            setForm({ key: '', label: '', dataType: 'string', group: '' });
            reload();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Add failed');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (def) => {
        if (!window.confirm(`Delete field "${def.key}"?`)) return;
        try {
            await deleteFieldDef(def._id);
            reload();
        } catch (err) {
            toast.error('Delete failed');
        }
    };

    return (
        <div className="space-y-4">
            <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                <Field label="Key (snake_case)"><input className="input" required value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} /></Field>
                <Field label="Label"><input className="input" required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></Field>
                <Field label="Data type">
                    <select className="input" value={form.dataType} onChange={(e) => setForm({ ...form, dataType: e.target.value })}>
                        <option value="string">string</option>
                        <option value="number">number</option>
                        <option value="boolean">boolean</option>
                        <option value="date">date</option>
                        <option value="enum">enum</option>
                    </select>
                </Field>
                <Field label="Group"><input className="input" value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })} /></Field>
                <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:bg-slate-300">
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add
                </button>
            </form>
            <div className="bg-white border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-left">
                        <tr>
                            <th className="px-3 py-2">Key</th>
                            <th className="px-3 py-2">Label</th>
                            <th className="px-3 py-2 w-20">Type</th>
                            <th className="px-3 py-2 w-32">Group</th>
                            <th className="px-3 py-2 w-16"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {defs.length === 0 && <tr><td colSpan="5" className="px-3 py-6 text-center text-slate-500">No field definitions yet.</td></tr>}
                        {defs.map((d) => (
                            <tr key={d._id} className="hover:bg-slate-50">
                                <td className="px-3 py-2 font-mono text-xs">{d.key}</td>
                                <td className="px-3 py-2">{d.label}</td>
                                <td className="px-3 py-2 text-slate-500 text-xs">{d.dataType}</td>
                                <td className="px-3 py-2 text-slate-500 text-xs">{d.group || '—'}</td>
                                <td className="px-3 py-2 text-right">
                                    <button onClick={() => handleDelete(d)} className="text-rose-600 hover:text-rose-700"><Trash2 size={14} /></button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

// ───── Taxonomy sub-tab ─────────────────────────────────────────────────────
const TaxonomyTab = () => {
    const [tx, setTx] = useState(null);
    const [text, setText] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        getTaxonomy().then(({ data }) => {
            setTx(data.data);
            setText(JSON.stringify(formatForEdit(data.data), null, 2));
        }).catch((e) => toast.error(e.response?.data?.message || 'Failed to load taxonomy'));
    }, []);

    const formatForEdit = (t) => ({
        lotTypes: t.lotTypes || [],
        lotActionMap: t.lotActionMap instanceof Map ? Object.fromEntries(t.lotActionMap) : (t.lotActionMap || {}),
        claimTypes: t.claimTypes || [],
        channelTypes: t.channelTypes || [],
        customerSegments: t.customerSegments || []
    });

    const handleSave = async () => {
        try {
            setSaving(true);
            const parsed = JSON.parse(text);
            const { data } = await updateTaxonomy(parsed);
            setTx(data.data);
            toast.success('Taxonomy saved');
        } catch (err) {
            toast.error(err.response?.data?.message || err.message);
        } finally {
            setSaving(false);
        }
    };

    if (!tx) return <div className="text-slate-500">Loading…</div>;

    return (
        <div className="space-y-3">
            <p className="text-sm text-slate-600">
                The taxonomy is the customer-defined vocabulary that replaces hardcoded brand strings.
                <span className="block text-xs text-slate-500 mt-1">
                    <strong>lotActionMap</strong> drives the no-rule-matched fallback per lot type — e.g. <code>{`{"first":"hold","final":"reject"}`}</code>.
                </span>
            </p>
            <textarea
                className="w-full font-mono text-xs px-3 py-2 border border-slate-300 rounded h-[400px]"
                value={text}
                onChange={(e) => setText(e.target.value)}
            />
            <button onClick={handleSave} disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:bg-slate-300">
                {saving && <Loader2 size={14} className="animate-spin" />} Save taxonomy
            </button>
        </div>
    );
};

// ───── Page shell ───────────────────────────────────────────────────────────
const RulesEditorPage = () => {
    const [tab, setTab] = useState('rules');
    const [pipeline, setPipeline] = useState('claims');
    const [fieldDefs, setFieldDefs] = useState([]);

    const reloadFieldDefs = () => {
        listFieldDefs().then(({ data }) => setFieldDefs(data.data || [])).catch(() => {});
    };
    useEffect(() => { reloadFieldDefs(); }, []);

    return (
        <div className="space-y-5">
            <div>
                <h1 className="text-2xl font-semibold text-slate-900">Rules</h1>
                <p className="text-sm text-slate-500 mt-1">
                    Admin-configurable payout rules. Conditions match against extracted fields; the first scoped match wins.
                </p>
            </div>

            <div className="flex gap-1 border-b border-slate-200">
                {[
                    { id: 'rules', label: 'Rules', icon: ListChecks },
                    { id: 'fields', label: 'Field Definitions', icon: FileText },
                    { id: 'taxonomy', label: 'Taxonomy', icon: Tag }
                ].map((t) => (
                    <button
                        key={t.id}
                        onClick={() => setTab(t.id)}
                        className={`inline-flex items-center gap-2 px-3 py-2 text-sm border-b-2 -mb-px ${
                            tab === t.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                    >
                        <t.icon size={14} /> {t.label}
                    </button>
                ))}
            </div>

            {tab === 'rules' && (
                <div className="space-y-3">
                    <div className="flex items-center gap-2 text-sm">
                        <span className="text-slate-500">Pipeline:</span>
                        {PIPELINES.map((p) => (
                            <button
                                key={p}
                                onClick={() => setPipeline(p)}
                                className={`px-3 py-1 rounded text-xs ${
                                    pipeline === p ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >{p}</button>
                        ))}
                        {fieldDefs.length === 0 && (
                            <span className="ml-auto inline-flex items-center gap-1 text-xs text-amber-700">
                                <AlertTriangle size={12} /> Define some fields in the Field Definitions tab before adding conditions.
                            </span>
                        )}
                    </div>
                    <RulesTab pipeline={pipeline} fieldDefs={fieldDefs} />
                </div>
            )}
            {tab === 'fields' && <FieldDefsTab defs={fieldDefs} reload={reloadFieldDefs} />}
            {tab === 'taxonomy' && <TaxonomyTab />}

            <style>{`.input { width: 100%; padding: 0.5rem 0.75rem; border: 1px solid rgb(203 213 225); border-radius: 0.375rem; font-size: 0.875rem; }
                     .input:focus { outline: none; box-shadow: 0 0 0 2px rgb(199 210 254); border-color: rgb(99 102 241); }`}</style>
        </div>
    );
};

export default RulesEditorPage;
