import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
    Plus, Trash2, Save, Lock, Unlock, RotateCcw, AlertTriangle, Loader2,
    ChevronDown, ChevronRight
} from 'lucide-react';
import {
    getClaimApprovals, updateClaimApprovals,
    resetClaimApprovals, getRollupOperatorLibrary
} from '../services/api';

const ClaimApprovalsPage = () => {
    const [config, setConfig] = useState(null);
    const [operators, setOperators] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [expanded, setExpanded] = useState({});

    const load = async () => {
        try {
            setLoading(true);
            const [c, o] = await Promise.all([getClaimApprovals(), getRollupOperatorLibrary()]);
            setConfig(c.data.data);
            setOperators(o.data.data.operators);
            setDirty(false);
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to load');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const patch = (updater) => {
        setConfig(prev => ({ ...prev, ...updater(prev) }));
        setDirty(true);
    };

    const save = async () => {
        if (config.isFrozen) {
            toast.error('Frozen. Unfreeze first.');
            return;
        }
        setSaving(true);
        try {
            const { data } = await updateClaimApprovals({ claims: config.claims });
            setConfig(data.data);
            setDirty(false);
            toast.success('Saved');
        } catch (e) {
            toast.error(e.response?.data?.message || 'Save failed');
        } finally {
            setSaving(false);
        }
    };

    const toggleFreeze = async () => {
        try {
            const { data } = await updateClaimApprovals({ isFrozen: !config.isFrozen });
            setConfig(data.data);
            toast.success(data.data.isFrozen ? 'Frozen' : 'Unfrozen');
        } catch (e) {
            toast.error(e.response?.data?.message || 'Toggle failed');
        }
    };

    const reset = async () => {
        if (!window.confirm('Reset to starter claim eligibilities? Existing rules and records are not touched.')) return;
        try {
            const { data } = await resetClaimApprovals();
            setConfig(data.data);
            setDirty(false);
            toast.success('Reset to starter');
        } catch (e) {
            toast.error(e.response?.data?.message || 'Reset failed');
        }
    };

    if (loading || !config) {
        return <div className="flex items-center gap-2 p-8 text-sm text-slate-500"><Loader2 className="animate-spin" size={16} /> Loading claim eligibilities…</div>;
    }

    const frozen = config.isFrozen;

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Claim Approvals</h1>
                    <p className="text-sm text-slate-500 mt-1">Rules that decide when each claim type gets approved. Each claim has: a trigger (when it applies to a record), an approval rule (when to say yes), and messages for the dealer when it's not approved.</p>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={toggleFreeze} className={`inline-flex items-center gap-2 px-3 py-2 text-sm rounded border ${frozen ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                        {frozen ? <Lock size={14} /> : <Unlock size={14} />} {frozen ? 'Frozen' : 'Editable'}
                    </button>
                    <button onClick={reset} disabled={frozen} className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50">
                        <RotateCcw size={14} /> Reset to starter
                    </button>
                    <button onClick={save} disabled={frozen || !dirty || saving} className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:opacity-50">
                        {saving ? <Loader2 className="animate-spin" size={14} /> : <Save size={14} />} Save
                    </button>
                </div>
            </div>

            <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-4 text-sm">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                <div>
                    <div className="font-semibold">Uses the same formulas as Verification Checks</div>
                    <div>Same 20 building blocks (and, or, not, document_valid, field_gt, record_field_equals, and so on). A claim can only be approved if the overall Verification Checks passed — if the customer or vehicle verification failed, no claim gets approved.</div>
                </div>
            </div>

            <OperatorReference operators={operators} />

            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-slate-900">Claims ({config.claims.length})</h2>
                    <button
                        onClick={() => patch(c => ({
                            claims: [...c.claims, {
                                key: '',
                                label: '',
                                triggerCondition: { op: 'true' },
                                eligibilityFormula: null,
                                approvedRemark: 'Approved',
                                ineligibleRemarks: [],
                                notTriggeredRemark: 'No Claim',
                                order: (c.claims.length + 1) * 10
                            }]
                        }))}
                        disabled={frozen}
                        className="inline-flex items-center gap-1 text-sm text-brand-700 hover:text-brand-900 disabled:opacity-50"
                    >
                        <Plus size={14} /> Add claim
                    </button>
                </div>

                {config.claims.map((cl, i) => (
                    <ClaimEditor
                        key={i}
                        claim={cl}
                        expanded={!!expanded[i]}
                        onToggle={() => setExpanded(e => ({ ...e, [i]: !e[i] }))}
                        onChange={updates => patch(c => ({
                            claims: c.claims.map((x, xi) => xi === i ? { ...x, ...updates } : x)
                        }))}
                        onRemove={() => patch(c => ({
                            claims: c.claims.filter((_, xi) => xi !== i)
                        }))}
                        frozen={frozen}
                    />
                ))}
            </div>
        </div>
    );
};

const OperatorReference = ({ operators }) => {
    const [open, setOpen] = useState(false);
    return (
        <div className="bg-white border border-slate-200 rounded-lg">
            <button onClick={() => setOpen(o => !o)} className="w-full flex items-center gap-2 p-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50">
                {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                Operator reference ({operators.length} available)
            </button>
            {open && (
                <div className="p-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                    {operators.map(op => (
                        <div key={op.name} className="p-2 bg-slate-50 rounded">
                            <div className="font-mono font-semibold text-slate-800">{op.name}</div>
                            <div className="text-slate-600">{op.label}</div>
                            {op.args && <div className="text-slate-400 mt-1">args: {JSON.stringify(op.args)}</div>}
                        </div>
                    ))}
                    <div className="p-2 bg-emerald-50 rounded col-span-1 md:col-span-2">
                        <div className="font-mono font-semibold text-emerald-900">Numeric field ops (Phase 4 additions)</div>
                        <div className="text-emerald-800 text-xs mt-1">
                            <code>field_gt / field_gte / field_lt / field_lte</code> — args: [doc_key, field_key, threshold]. Example: <code>{"{ op: 'field_gt', args: ['tax_invoice', 'document_retail_amount', 0] }"}</code>
                            <br />
                            <code>record_field_contains</code> — args: [field_key, substring]. Case-insensitive substring match on a Mongo record field.
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

const ClaimEditor = ({ claim, expanded, onToggle, onChange, onRemove, frozen }) => {
    return (
        <div className="bg-white border border-slate-200 rounded-lg">
            <div className="flex items-center gap-2 p-3 cursor-pointer hover:bg-slate-50" onClick={onToggle}>
                <button className="text-slate-500">{expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                <div className="flex-1">
                    <div className="text-sm font-semibold text-slate-900">{claim.label || <span className="text-slate-400">Unnamed</span>} <span className="text-xs font-mono text-slate-500 ml-2">{claim.key}</span></div>
                    <div className="text-xs text-slate-500">{claim.ineligibleRemarks.length} rejection messages · trigger: {claim.triggerCondition ? JSON.stringify(claim.triggerCondition).slice(0, 40) : '—'}</div>
                </div>
                <button disabled={frozen} onClick={e => { e.stopPropagation(); if (window.confirm(`Delete claim "${claim.label || claim.key}"?`)) onRemove(); }} className="text-rose-600 hover:text-rose-800 disabled:opacity-30">
                    <Trash2 size={14} />
                </button>
            </div>

            {expanded && (
                <div className="p-4 border-t border-slate-200 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <LabeledInput label="Key" mono value={claim.key} onChange={v => onChange({ key: v })} disabled={frozen} />
                        <LabeledInput label="Label" value={claim.label} onChange={v => onChange({ label: v })} disabled={frozen} />
                        <LabeledInput label="Approved remark" value={claim.approvedRemark} onChange={v => onChange({ approvedRemark: v })} disabled={frozen} />
                        <LabeledInput label="Not-triggered remark (when this claim doesn't apply)" value={claim.notTriggeredRemark} onChange={v => onChange({ notTriggeredRemark: v })} disabled={frozen} />
                        <LabeledInput label="Order" type="number" value={claim.order} onChange={v => onChange({ order: parseInt(v) || 0 })} disabled={frozen} />
                    </div>

                    <JsonExpressionField
                        label="triggerCondition — when this claim applies (e.g. record.retailClaim == 'Yes')"
                        value={claim.triggerCondition}
                        onChange={v => onChange({ triggerCondition: v })}
                        disabled={frozen}
                    />

                    <JsonExpressionField
                        label="Approval formula — when this claim gets approved (must evaluate true)"
                        value={claim.eligibilityFormula}
                        onChange={v => onChange({ eligibilityFormula: v })}
                        disabled={frozen}
                    />

                    <IneligibleRemarksEditor
                        remarks={claim.ineligibleRemarks}
                        onChange={rs => onChange({ ineligibleRemarks: rs })}
                        frozen={frozen}
                    />
                </div>
            )}
        </div>
    );
};

const JsonExpressionField = ({ label, value, onChange, disabled }) => {
    const [text, setText] = useState(JSON.stringify(value, null, 2));
    const [error, setError] = useState('');

    useEffect(() => { setText(JSON.stringify(value, null, 2)); }, [value]);

    const commit = () => {
        try {
            const parsed = text.trim() === '' || text.trim() === 'null' ? null : JSON.parse(text);
            setError('');
            onChange(parsed);
        } catch (e) {
            setError(e.message);
        }
    };

    return (
        <div>
            <label className="text-xs uppercase text-slate-500 mb-1 block">{label}</label>
            <textarea
                disabled={disabled}
                className={`input w-full font-mono text-xs min-h-[100px] ${error ? 'border-rose-400' : ''}`}
                value={text}
                onChange={e => setText(e.target.value)}
                onBlur={commit}
                spellCheck={false}
            />
            {error && <div className="text-xs text-rose-600 mt-1">{error}</div>}
        </div>
    );
};

const IneligibleRemarksEditor = ({ remarks, onChange, frozen }) => {
    const setRow = (i, updates) => onChange(remarks.map((r, idx) => idx === i ? { ...r, ...updates } : r));
    const add = () => onChange([...remarks, { when: { op: 'true' }, message: '' }]);
    const remove = (i) => onChange(remarks.filter((_, idx) => idx !== i));

    return (
        <div>
            <div className="text-xs uppercase text-slate-500 mb-2">Rejection Messages (first matching `when` wins when claim is not approved)</div>
            <div className="space-y-2">
                {remarks.map((r, i) => (
                    <div key={i} className="bg-slate-50 border border-slate-200 rounded p-2 space-y-2">
                        <div className="flex items-start gap-2">
                            <span className="text-xs text-slate-500 mt-2 font-mono">#{i + 1}</span>
                            <div className="flex-1">
                                <JsonExpressionField
                                    label="When (expression)"
                                    value={r.when}
                                    onChange={v => setRow(i, { when: v })}
                                    disabled={frozen}
                                />
                            </div>
                            <button disabled={frozen} onClick={() => remove(i)} className="text-rose-600 hover:text-rose-800 mt-6 disabled:opacity-30"><Trash2 size={14} /></button>
                        </div>
                        <input
                            disabled={frozen}
                            className="input w-full text-sm"
                            placeholder="Message shown when this remark fires"
                            value={r.message || ''}
                            onChange={e => setRow(i, { message: e.target.value })}
                        />
                    </div>
                ))}
                {remarks.length === 0 && <div className="text-sm text-slate-400 italic px-2">No rejection messages yet.</div>}
            </div>
            <button onClick={add} disabled={frozen} className="mt-2 inline-flex items-center gap-1 text-sm text-brand-700 hover:text-brand-900 disabled:opacity-50">
                <Plus size={14} /> Add remark
            </button>
        </div>
    );
};

const LabeledInput = ({ label, value, onChange, type = 'text', disabled = false, mono = false }) => (
    <div>
        <label className="text-xs uppercase text-slate-500 mb-1 block">{label}</label>
        <input disabled={disabled} type={type} className={`input w-full ${mono ? 'font-mono text-sm' : ''}`} value={value ?? ''} onChange={e => onChange(e.target.value)} />
    </div>
);

export default ClaimApprovalsPage;
