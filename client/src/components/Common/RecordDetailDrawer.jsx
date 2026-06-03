import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import StatusProgressBar from './StatusProgressBar';
import RelationshipBadge from './RelationshipBadge';

const FIELD_LABELS = {
    dealerCode: 'Dealer Code',
    dealerName: 'Dealer Name',
    dealershipName: 'Dealership Name',
    region: 'Region',
    state: 'State',
    city: 'City',
    chassisNo: 'Chassis No',
    engineNo: 'Engine No',
    modelName: 'Model Name',
    variantName: 'Variant Name',
    colour: 'Colour',
    retailDate: 'Retail Date',
    invoiceDate: 'Invoice Date',
    invoiceNo: 'Invoice No',
    customerName: 'Customer Name',
    customerType: 'Customer Type',
    mobileNo: 'Mobile No',
    emailId: 'Email ID',
    address: 'Address',
    pincode: 'Pincode',
    financeType: 'Finance Type',
    bankName: 'Bank Name',
    loanAmount: 'Loan Amount',
    rtoCity: 'RTO City',
    rtoState: 'RTO State',
    registrationNo: 'Registration No',
    registrationDate: 'Registration Date',
    status: 'Status',
    reviewComments: 'Review Comments',
    createdAt: 'Created At',
    updatedAt: 'Updated At',
};

const DATE_FIELDS = ['retailDate', 'invoiceDate', 'registrationDate', 'createdAt', 'updatedAt'];

function formatValue(key, value) {
    if (value === undefined || value === null || value === '') return '—';
    if (DATE_FIELDS.includes(key)) {
        try { return new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); } catch { return value; }
    }
    return String(value);
}

// Keys that are internal/not useful to show
const EXCLUDE_KEYS = ['_id', '__v', 'uploadData1stLot', 'uploadDataFinalLot', 'uploadData2ndLot', 'brand', 'brandId', 'relationshipVerdict'];

const RecordDetailDrawer = ({ record, onClose }) => {
    // Close on Escape
    useEffect(() => {
        const handler = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [onClose]);

    if (!record) return null;

    const entries = Object.entries(record).filter(([k]) => !EXCLUDE_KEYS.includes(k));

    return (
        <>
            {/* Backdrop */}
            <div
                className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40 transition-opacity"
                onClick={onClose}
            />

            {/* Drawer Panel */}
            <div className="fixed right-0 top-0 h-full w-full max-w-xl bg-white shadow-2xl z-50 flex flex-col overflow-hidden animate-slide-in-right">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 bg-[#1e293b] text-white">
                    <div>
                        <h2 className="text-lg font-bold">Record Details</h2>
                        <p className="text-xs text-green-200 mt-0.5">{record.dealerName || record.dealerCode || 'Dealer'}</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Progress Bar */}
                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
                    <StatusProgressBar
                        status={record.status || 'Pending for Submission'}
                        className="w-full max-w-full shadow-none border-0 bg-transparent p-0"
                    />
                    {record.relationshipVerdict && (
                        <div className="mt-3">
                            <RelationshipBadge verdict={record.relationshipVerdict} />
                        </div>
                    )}
                </div>

                {/* Fields */}
                <div className="flex-1 overflow-y-auto px-6 py-4 space-y-1">
                    <div className="grid grid-cols-1 gap-3">
                        {entries.map(([key, value]) => {
                            if (key === 'status') return null; // already shown in progress bar
                            const label = FIELD_LABELS[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
                            const display = formatValue(key, value);
                            return (
                                <div key={key} className="flex items-start gap-3 py-2 border-b border-gray-50 last:border-0">
                                    <span className="text-xs text-gray-500 font-medium min-w-[140px] pt-0.5">{label}</span>
                                    <span className={`text-sm font-medium flex-1 break-words ${key === 'reviewComments' ? 'text-red-600 bg-red-50 px-2 py-1 rounded' : 'text-gray-800'}`}>
                                        {display}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-3 border-t border-gray-100 bg-gray-50 flex justify-end">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 text-sm bg-[#1e293b] text-white rounded-lg hover:bg-[#0a2a21] transition-colors"
                    >
                        Close
                    </button>
                </div>
            </div>

            <style>{`
                @keyframes slide-in-right {
                    from { transform: translateX(100%); }
                    to { transform: translateX(0); }
                }
                .animate-slide-in-right {
                    animation: slide-in-right 0.25s cubic-bezier(0.4, 0, 0.2, 1);
                }
            `}</style>
        </>
    );
};

export default RecordDetailDrawer;