import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
    Plus, Trash2, Save, Lock, Unlock, RotateCcw, AlertTriangle, Loader2,
    ChevronDown, ChevronRight, X
} from 'lucide-react';
import {
    getDocumentGuidelines, updateDocumentGuidelines,
    resetDocumentGuidelines, getCheckLibrary
} from '../services/api';

const FIELD_TYPES = ['string', 'number', 'boolean', 'date'];

const DocumentGuidelinesPage = () => {
    const [guidelines, setGuidelines] = useState(null);
    const [library, setLibrary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [expanded, setExpanded] = useState({});

    const load = async () => {
        try {
            setLoading(true);
            const [g, l] = await Promise.all([getDocumentGuidelines(), getCheckLibrary()]);
            setGuidelines(g.data.data);
            setLibrary(l.data.data);
            setDirty(false);
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to load');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const patch = (updater) => {
        setGuidelines(prev => ({ ...prev, ...updater(prev) }));
        setDirty(true);
    };

    const save = async () => {
        if (guidelines.isFrozen) {
            toast.error('Guidelines are frozen. Unfreeze first.');
            return;
        }
        setSaving(true);
        try {
            const { data } = await updateDocumentGuidelines({
                categories: guidelines.categories,
                documents: guidelines.documents
            });
            setGuidelines(data.data);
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
            const { data } = await updateDocumentGuidelines({ isFrozen: !guidelines.isFrozen });
            setGuidelines(data.data);
            toast.success(data.data.isFrozen ? 'Frozen' : 'Unfrozen');
        } catch (e) {
            toast.error(e.response?.data?.message || 'Toggle failed');
        }
    };

    const reset = async () => {
        if (!window.confirm('Reset to starter guidelines? Existing rules and records are not touched, but this will replace your current guideline document.')) return;
        try {
            const { data } = await resetDocumentGuidelines();
            setGuidelines(data.data);
            setDirty(false);
            toast.success('Reset to starter');
        } catch (e) {
            toast.error(e.response?.data?.message || 'Reset failed');
        }
    };

    if (loading || !guidelines || !library) {
        return <div className="flex items-center gap-2 p-8 text-sm text-slate-500"><Loader2 className="animate-spin" size={16} /> Loading guidelines…</div>;
    }

    const frozen = guidelines.isFrozen;

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Documents to Check</h1>
                    <p className="text-sm text-slate-500 mt-1">Tell the system which documents to look for in each PDF, what fields to read from them, and what makes each document valid.</p>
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
                        className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50"
                    >
                        <RotateCcw size={14} /> Reset to starter
                    </button>
                    <button
                        onClick={save}
                        disabled={frozen || !dirty || saving}
                        className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700 disabled:opacity-50"
                    >
                        {saving ? <Loader2 className="animate-spin" size={14} /> : <Save size={14} />} Save
                    </button>
                </div>
            </div>

            <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-4 text-sm">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                <div>
                    <div className="font-semibold">One-time brand setup</div>
                    <div>These settings decide what the AI looks for when reading each PDF and what makes every document valid. Changes take effect on the next upload.</div>
                </div>
            </div>

            <CategoriesEditor guidelines={guidelines} patch={patch} frozen={frozen} />

            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-slate-900">Documents ({guidelines.documents.length})</h2>
                    <button
                        onClick={() => patch(g => ({
                            documents: [...g.documents, {
                                key: '',
                                label: '',
                                category: g.categories[0]?.key || '',
                                llmTypeName: '',
                                keywords: [],
                                fields: [],
                                crossFieldChecks: [],
                                required: false,
                                order: (g.documents.length + 1) * 10
                            }]
                        }))}
                        disabled={frozen}
                        className="inline-flex items-center gap-1 text-sm text-brand-700 hover:text-brand-900 disabled:opacity-50"
                    >
                        <Plus size={14} /> Add document
                    </button>
                </div>

                {guidelines.documents.map((d, i) => (
                    <DocumentEditor
                        key={i}
                        idx={i}
                        doc={d}
                        categories={guidelines.categories}
                        library={library}
                        expanded={!!expanded[i]}
                        onToggle={() => setExpanded(e => ({ ...e, [i]: !e[i] }))}
                        onChange={(updates) => patch(g => ({
                            documents: g.documents.map((x, xi) => xi === i ? { ...x, ...updates } : x)
                        }))}
                        onRemove={() => patch(g => ({
                            documents: g.documents.filter((_, xi) => xi !== i)
                        }))}
                        frozen={frozen}
                    />
                ))}
            </div>
        </div>
    );
};

// ── Categories editor ───────────────────────────────────────────────────────
const CategoriesEditor = ({ guidelines, patch, frozen }) => {
    const rows = guidelines.categories;
    const setRow = (i, updates) => patch(g => ({
        categories: g.categories.map((r, idx) => idx === i ? { ...r, ...updates } : r)
    }));
    const add = () => patch(g => ({
        categories: [...g.categories, { key: '', label: '', order: (g.categories.length + 1) * 10 }]
    }));
    const remove = (i) => patch(g => ({
        categories: g.categories.filter((_, idx) => idx !== i)
    }));

    return (
        <div className="space-y-2">
            <h2 className="text-lg font-semibold text-slate-900">Categories</h2>
            <p className="text-sm text-slate-600">Categories are just labels — they help you group related documents together on this page and in the AI prompt.</p>
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                            <th className="p-3 text-left">Key</th>
                            <th className="p-3 text-left">Label</th>
                            <th className="p-3 text-left w-24">Order</th>
                            <th className="p-3 w-10"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {rows.map((r, i) => (
                            <tr key={i}>
                                <td className="p-2"><input disabled={frozen} className="input w-full font-mono text-xs" value={r.key} onChange={e => setRow(i, { key: e.target.value })} /></td>
                                <td className="p-2"><input disabled={frozen} className="input w-full" value={r.label} onChange={e => setRow(i, { label: e.target.value })} /></td>
                                <td className="p-2"><input disabled={frozen} type="number" className="input w-full" value={r.order} onChange={e => setRow(i, { order: parseInt(e.target.value) || 0 })} /></td>
                                <td className="p-2 text-right"><button disabled={frozen} onClick={() => remove(i)} className="text-rose-600 hover:text-rose-800 disabled:opacity-30"><Trash2 size={14} /></button></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <button onClick={add} disabled={frozen} className="inline-flex items-center gap-1 text-sm text-brand-700 hover:text-brand-900 disabled:opacity-50">
                <Plus size={14} /> Add category
            </button>
        </div>
    );
};

// ── Single document card (collapsible) ──────────────────────────────────────
const DocumentEditor = ({ idx, doc, categories, library, expanded, onToggle, onChange, onRemove, frozen }) => {
    return (
        <div className="bg-white border border-slate-200 rounded-lg">
            <div className="flex items-center gap-2 p-3 cursor-pointer hover:bg-slate-50" onClick={onToggle}>
                <button className="text-slate-500">{expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                <div className="flex-1">
                    <div className="text-sm font-semibold text-slate-900">{doc.label || <span className="text-slate-400">Unnamed document</span>} <span className="text-xs font-normal text-slate-500 ml-2 font-mono">{doc.key}</span></div>
                    <div className="text-xs text-slate-500">{doc.category} · {doc.fields.length} fields · {doc.crossFieldChecks.length} cross-checks · {doc.keywords.length} keywords</div>
                </div>
                <button
                    disabled={frozen}
                    onClick={e => { e.stopPropagation(); if (window.confirm(`Delete document "${doc.label || doc.key}"?`)) onRemove(); }}
                    className="text-rose-600 hover:text-rose-800 disabled:opacity-30"
                >
                    <Trash2 size={14} />
                </button>
            </div>

            {expanded && (
                <div className="p-4 border-t border-slate-200 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <LabeledInput label="Key (internal)" mono value={doc.key} onChange={v => onChange({ key: v })} disabled={frozen} />
                        <LabeledInput label="Label (display)" value={doc.label} onChange={v => onChange({ label: v })} disabled={frozen} />
                        <div>
                            <label className="text-xs uppercase text-slate-500 mb-1 block">Category</label>
                            <select disabled={frozen} className="input w-full" value={doc.category} onChange={e => onChange({ category: e.target.value })}>
                                {categories.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                            </select>
                        </div>
                        <LabeledInput label="LLM Type Name (what Claude returns)" mono value={doc.llmTypeName} onChange={v => onChange({ llmTypeName: v })} disabled={frozen} />
                        <LabeledInput label="Order" type="number" value={doc.order} onChange={v => onChange({ order: parseInt(v) || 0 })} disabled={frozen} />
                        <div className="flex items-center gap-2 pt-5">
                            <input disabled={frozen} type="checkbox" checked={doc.required} onChange={e => onChange({ required: e.target.checked })} id={`req-${idx}`} />
                            <label htmlFor={`req-${idx}`} className="text-sm text-slate-700">Required document</label>
                        </div>
                    </div>

                    <KeywordsEditor keywords={doc.keywords} onChange={kws => onChange({ keywords: kws })} frozen={frozen} />

                    <FieldsEditor fields={doc.fields} onChange={fs => onChange({ fields: fs })} library={library} frozen={frozen} />

                    <CrossFieldChecksEditor
                        checks={doc.crossFieldChecks}
                        fields={doc.fields}
                        library={library}
                        onChange={cs => onChange({ crossFieldChecks: cs })}
                        frozen={frozen}
                    />
                </div>
            )}
        </div>
    );
};

// ── Keywords editor (chip input) ────────────────────────────────────────────
const KeywordsEditor = ({ keywords, onChange, frozen }) => {
    const [draft, setDraft] = useState('');
    return (
        <div>
            <div className="text-xs uppercase text-slate-500 mb-1">Keywords (help the LLM identify this document)</div>
            <div className="flex flex-wrap gap-2 items-center border border-slate-200 rounded p-2 min-h-[42px]">
                {keywords.map((k, i) => (
                    <span key={i} className="inline-flex items-center gap-1 bg-slate-100 text-slate-800 text-xs rounded px-2 py-1">
                        {k}
                        <button disabled={frozen} onClick={() => onChange(keywords.filter((_, xi) => xi !== i))} className="hover:text-rose-600 disabled:opacity-30"><X size={12} /></button>
                    </span>
                ))}
                <input
                    disabled={frozen}
                    className="flex-1 min-w-[120px] text-sm outline-none bg-transparent"
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === 'Enter' && draft.trim()) {
                            onChange([...keywords, draft.trim()]);
                            setDraft('');
                            e.preventDefault();
                        }
                    }}
                    onBlur={() => {
                        if (draft.trim()) {
                            onChange([...keywords, draft.trim()]);
                            setDraft('');
                        }
                    }}
                    placeholder="Type and press Enter…"
                />
            </div>
        </div>
    );
};

// ── Fields editor ───────────────────────────────────────────────────────────
const FieldsEditor = ({ fields, onChange, library, frozen }) => {
    const setRow = (i, updates) => onChange(fields.map((r, idx) => idx === i ? { ...r, ...updates } : r));
    const add = () => onChange([...fields, { key: '', label: '', type: 'string', check: null }]);
    const remove = (i) => onChange(fields.filter((_, idx) => idx !== i));

    return (
        <div>
            <div className="text-xs uppercase text-slate-500 mb-2">Fields to Extract</div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="text-xs uppercase tracking-wide text-slate-500 bg-slate-100">
                        <tr>
                            <th className="p-2 text-left">Key</th>
                            <th className="p-2 text-left">Label</th>
                            <th className="p-2 text-left w-28">Type</th>
                            <th className="p-2 text-left">Check</th>
                            <th className="p-2 w-10"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                        {fields.map((f, i) => (
                            <tr key={i} className="bg-white">
                                <td className="p-2"><input disabled={frozen} className="input w-full font-mono text-xs" value={f.key} onChange={e => setRow(i, { key: e.target.value })} /></td>
                                <td className="p-2"><input disabled={frozen} className="input w-full" value={f.label} onChange={e => setRow(i, { label: e.target.value })} /></td>
                                <td className="p-2">
                                    <select disabled={frozen} className="input w-full" value={f.type} onChange={e => setRow(i, { type: e.target.value, check: null })}>
                                        {FIELD_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                                    </select>
                                </td>
                                <td className="p-2"><CheckPicker field={f} onChange={c => setRow(i, { check: c })} library={library.fieldChecks} frozen={frozen} /></td>
                                <td className="p-2"><button disabled={frozen} onClick={() => remove(i)} className="text-rose-600 hover:text-rose-800 disabled:opacity-30"><Trash2 size={14} /></button></td>
                            </tr>
                        ))}
                        {fields.length === 0 && <tr><td colSpan="5" className="p-4 text-center text-slate-400 text-sm">No fields. Add one to extract data from this document.</td></tr>}
                    </tbody>
                </table>
            </div>
            <button onClick={add} disabled={frozen} className="mt-2 inline-flex items-center gap-1 text-sm text-brand-700 hover:text-brand-900 disabled:opacity-50">
                <Plus size={14} /> Add field
            </button>
        </div>
    );
};

// ── Per-field check picker ──────────────────────────────────────────────────
const CheckPicker = ({ field, onChange, library, frozen }) => {
    const available = library.filter(c => c.appliesTo.includes(field.type));
    const currentName = field.check?.name || '';
    const currentDef = library.find(c => c.name === currentName);

    return (
        <div className="space-y-1">
            <select
                disabled={frozen}
                className="input w-full"
                value={currentName}
                onChange={e => {
                    const name = e.target.value;
                    if (!name) return onChange(null);
                    const def = library.find(c => c.name === name);
                    const args = {};
                    for (const a of def.args) args[a.key] = '';
                    onChange({ name, args });
                }}
            >
                <option value="">(no check)</option>
                {available.map(c => <option key={c.name} value={c.name}>{c.label}</option>)}
            </select>
            {currentDef && currentDef.args.length > 0 && (
                <div className="pl-2 space-y-1">
                    {currentDef.args.map(a => (
                        <input
                            key={a.key}
                            disabled={frozen}
                            className="input w-full text-xs"
                            placeholder={a.label}
                            value={field.check?.args?.[a.key] ?? ''}
                            onChange={e => onChange({
                                name: currentName,
                                args: { ...(field.check?.args || {}), [a.key]: a.type === 'number' ? parseFloat(e.target.value) || 0 : e.target.value }
                            })}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

// ── Cross-field checks editor ───────────────────────────────────────────────
const CrossFieldChecksEditor = ({ checks, fields, library, onChange, frozen }) => {
    const setRow = (i, updates) => onChange(checks.map((r, idx) => idx === i ? { ...r, ...updates } : r));
    const add = () => onChange([...checks, { name: 'any_of', args: { fields: [] } }]);
    const remove = (i) => onChange(checks.filter((_, idx) => idx !== i));

    return (
        <div>
            <div className="text-xs uppercase text-slate-500 mb-2">Cross-Field Checks (OR-style logic across multiple fields)</div>
            <div className="space-y-2">
                {checks.map((c, i) => {
                    const def = library.crossFieldChecks.find(x => x.name === c.name);
                    return (
                        <div key={i} className="bg-slate-50 border border-slate-200 rounded p-2 flex items-start gap-2">
                            <div className="flex-1 space-y-2">
                                <select disabled={frozen} className="input w-full" value={c.name} onChange={e => {
                                    const def = library.crossFieldChecks.find(x => x.name === e.target.value);
                                    const args = {};
                                    for (const a of def.args) args[a.key] = a.type === 'string_array' ? [] : '';
                                    setRow(i, { name: e.target.value, args });
                                }}>
                                    {library.crossFieldChecks.map(x => <option key={x.name} value={x.name}>{x.label}</option>)}
                                </select>
                                {def?.args.map(a => a.type === 'string_array' ? (
                                    <FieldMultiSelect
                                        key={a.key}
                                        options={fields.map(f => f.key)}
                                        value={c.args?.[a.key] || []}
                                        onChange={v => setRow(i, { name: c.name, args: { ...(c.args || {}), [a.key]: v } })}
                                        frozen={frozen}
                                    />
                                ) : (
                                    <input key={a.key} disabled={frozen} className="input w-full text-xs" placeholder={a.label} value={c.args?.[a.key] ?? ''} onChange={e => setRow(i, { name: c.name, args: { ...(c.args || {}), [a.key]: e.target.value } })} />
                                ))}
                            </div>
                            <button disabled={frozen} onClick={() => remove(i)} className="text-rose-600 hover:text-rose-800 mt-2 disabled:opacity-30"><Trash2 size={14} /></button>
                        </div>
                    );
                })}
                {checks.length === 0 && <div className="text-sm text-slate-400 italic px-2">No cross-field checks. Add one to combine multiple field results (e.g. "stamp OR signature").</div>}
            </div>
            <button onClick={add} disabled={frozen} className="mt-2 inline-flex items-center gap-1 text-sm text-brand-700 hover:text-brand-900 disabled:opacity-50">
                <Plus size={14} /> Add cross-field check
            </button>
        </div>
    );
};

// ── Multi-select of field keys ──────────────────────────────────────────────
const FieldMultiSelect = ({ options, value, onChange, frozen }) => {
    return (
        <div className="flex flex-wrap gap-1 border border-slate-200 rounded p-1 bg-white">
            {options.length === 0 && <span className="text-xs text-slate-400 italic px-1">No fields defined yet</span>}
            {options.map(opt => {
                const checked = value.includes(opt);
                return (
                    <label key={opt} className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded cursor-pointer ${checked ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-600'}`}>
                        <input
                            disabled={frozen}
                            type="checkbox"
                            className="hidden"
                            checked={checked}
                            onChange={() => onChange(checked ? value.filter(v => v !== opt) : [...value, opt])}
                        />
                        {opt}
                    </label>
                );
            })}
        </div>
    );
};

const LabeledInput = ({ label, value, onChange, type = 'text', disabled = false, mono = false }) => (
    <div>
        <label className="text-xs uppercase text-slate-500 mb-1 block">{label}</label>
        <input
            disabled={disabled}
            type={type}
            className={`input w-full ${mono ? 'font-mono text-sm' : ''}`}
            value={value ?? ''}
            onChange={e => onChange(e.target.value)}
        />
    </div>
);

export default DocumentGuidelinesPage;
