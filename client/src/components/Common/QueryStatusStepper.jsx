import React from 'react';
import { Check } from 'lucide-react';

const DOC_STEPS = [
    { label: 'Pending for Submission', key: 'pending' },
    { label: 'Under 1st Lot Review', key: '1st_lot' },
    { label: 'Processed 1st Lot', key: 'processed' },
    { label: 'Under Final Review', key: 'final_review' },
    { label: 'Final Processing Done', key: 'done' },
];

const RTO_STEPS = [
    { label: 'Pending for Submission', key: 'pending' },
    { label: 'Under 1st Lot Review', key: '1st_lot' },
    { label: 'Processed 1st Lot', key: 'processed' },
    { label: 'Under Final Review', key: 'final_review' },
    { label: 'RTO - Final Processing Done', key: 'done' },
];

/**
 * Maps a record status string to the active step index (0-based).
 * Returns the index of the step that is currently active.
 */
const getActiveStepIndex = (status, type) => {
    if (!status) return 0;
    const s = status.toLowerCase().trim();

    if (type === 'rto') {
        if (s.includes('final processing done') || s.includes('rto - final') || s === 'approved' || s.includes('time barred')) return 4;
        if (s.includes('under final review')) return 3;
        if (s.includes('processed 1st lot') || s.includes('rejected') || s.includes('approved - first lot') || s.includes('second lot pending')) return 2;
        if (s.includes('1st lot review')) return 1;
        return 0; // pending for submission
    }

    // Doc verification steps
    if (s.includes('final processing done') || s === 'approved' || s.includes('time barred')) return 4;
    if (s.includes('under final review')) return 3;
    if (s.includes('processed 1st lot') || s.includes('rejected') || s.includes('final lot')) return 2;
    if (s.includes('under 1st lot review')) return 1;
    return 0; // pending for submission
};

const QueryStatusStepper = ({ status, type = 'doc' }) => {
    const steps = type === 'rto' ? RTO_STEPS : DOC_STEPS;
    const activeIndex = getActiveStepIndex(status, type);

    return (
        <div className="px-2 pt-3 pb-5">
            <div className="flex items-start justify-between relative">
                {/* Connecting line background */}
                <div className="absolute top-[18px] left-0 right-0 h-[2px] bg-gray-200 z-0" />

                {steps.map((step, index) => {
                    const isCompleted = index < activeIndex;
                    const isActive = index === activeIndex;
                    const isFuture = index > activeIndex;

                    return (
                        <div key={step.key} className="flex flex-col items-center relative z-10" style={{ flex: 1 }}>
                            {/* Circle */}
                            <div
                                className={`
                                    flex items-center justify-center w-9 h-9 rounded-full border-2 text-sm font-semibold transition-all duration-300
                                    ${isCompleted
                                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-200'
                                        : isActive
                                        ? 'bg-white border-indigo-600 text-indigo-600 shadow-md shadow-indigo-100'
                                        : 'bg-white border-gray-300 text-gray-400'
                                    }
                                `}
                            >
                                {isCompleted ? (
                                    <Check size={16} strokeWidth={3} />
                                ) : (
                                    <span>{String(index + 1).padStart(2, '0')}</span>
                                )}
                            </div>

                            {/* Label */}
                            <div className="mt-2 text-center px-1" style={{ maxWidth: '90px' }}>
                                <p
                                    className={`text-[11px] leading-tight font-medium
                                        ${isCompleted ? 'text-indigo-600' : isActive ? 'text-indigo-700 font-semibold' : 'text-gray-400'}
                                    `}
                                >
                                    {step.label}
                                </p>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default QueryStatusStepper;