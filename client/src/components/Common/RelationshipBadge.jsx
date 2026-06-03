import React, { useState } from 'react';

/**
 * RelationshipBadge — surfaces the FamilyRelationResolver verdict on a record.
 *
 * Reads `record.relationshipVerdict` ({ relationship, confidence, evidence[] })
 * and renders a colored chip. Hover/click reveals the supporting evidence so an
 * auditor can see *why* the system inferred the relationship.
 */

const TIER = {
    self: { label: 'Self', tone: 'emerald' },
    spouse: { label: 'Spouse', tone: 'sky' },
    parent: { label: 'Parent', tone: 'sky' },
    child: { label: 'Child', tone: 'sky' },
    sibling: { label: 'Sibling', tone: 'sky' },
    household_member: { label: 'Household', tone: 'amber' },
    unrelated: { label: 'Unrelated', tone: 'rose' },
    unknown: { label: 'Unknown', tone: 'slate' }
};

const TONE_CLASSES = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    sky: 'bg-sky-50 text-sky-700 border-sky-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    slate: 'bg-slate-50 text-slate-700 border-slate-200'
};

const RelationshipBadge = ({ verdict }) => {
    const [open, setOpen] = useState(false);
    if (!verdict || !verdict.relationship) return null;

    const tier = TIER[verdict.relationship] || TIER.unknown;
    const confPct = Math.round((Number(verdict.confidence) || 0) * 100);
    const evidence = Array.isArray(verdict.evidence) ? verdict.evidence : [];

    return (
        <div className="relative inline-block">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full border text-xs font-medium ${TONE_CLASSES[tier.tone]} hover:opacity-80 transition`}
                title={`Click to ${open ? 'hide' : 'show'} evidence`}
            >
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
                <span>Family: {tier.label}</span>
                <span className="opacity-60">· {confPct}%</span>
            </button>

            {open && evidence.length > 0 && (
                <div className="absolute z-30 mt-2 w-80 rounded-lg border border-gray-200 bg-white shadow-lg p-3 text-xs">
                    <div className="font-semibold text-gray-700 mb-1.5">
                        Why we inferred {tier.label.toLowerCase()}
                    </div>
                    <ul className="space-y-1.5">
                        {evidence.map((e, i) => (
                            <li key={i} className="border-l-2 border-gray-200 pl-2">
                                <div className="text-gray-800 font-medium">{e.rule || 'signal'}</div>
                                <div className="text-gray-500">
                                    <span className="text-gray-400">source:</span> {e.source || '—'}
                                </div>
                                {e.score != null && (
                                    <div className="text-gray-500">
                                        <span className="text-gray-400">score:</span> {Math.round(e.score * 100)}%
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
};

export default RelationshipBadge;
