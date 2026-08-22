import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Lock, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { getSalesRecords, getUploadGate } from '../services/api';
import { useBrand } from '../context/BrandContext';
import StatusBadge from '../components/Common/StatusBadge';
import DealerDocumentUpload from '../components/dealer/DealerDocumentUpload';

/**
 * Dealer view of the Upload Data screen.
 *
 * Gate: until the auditor has uploaded the retail (sales) file, the dealer
 * cannot upload any documents — the table renders, but every per-record
 * upload widget is replaced with a locked-state notice.
 */
const DealerUploadDataPage = () => {
    const { brand } = useBrand();
    const [records, setRecords] = useState([]);
    const [loading, setLoading] = useState(true);
    const [gateOpen, setGateOpen] = useState(null); // null = unknown
    const [params, setParams] = useState({ page: 1, limit: 10, search: '' });
    const [pagination, setPagination] = useState({});

    const fetchGate = async () => {
        try {
            const { data } = await getUploadGate();
            setGateOpen(!!data?.data?.retailMasterUploaded);
        } catch {
            setGateOpen(false);
        }
    };

    const fetchRecords = async () => {
        setLoading(true);
        try {
            const { data } = await getSalesRecords({ ...params, brand });
            setRecords(data.data || []);
            setPagination(data.pagination || {});
        } catch {
            toast.error('Failed to load records');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchGate(); }, []);
    useEffect(() => { fetchRecords(); }, [params, brand]);

    const handleUploaded = (updated) => {
        if (!updated) return fetchRecords();
        setRecords(prev => prev.map(r => r._id === updated.recordId
            ? { ...r, ...updated, _id: r._id }
            : r));
        fetchRecords();
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Upload Documents</h1>
                    <p className="text-gray-500 text-sm">Submit your KYC and claim documents for each chassis</p>
                </div>
                <button
                    onClick={() => { fetchGate(); fetchRecords(); }}
                    className="flex items-center gap-2 px-3 py-1.5 text-sm border rounded-md text-gray-600 hover:bg-gray-50"
                >
                    <RefreshCw size={14} /> Refresh
                </button>
            </div>

            {gateOpen === false && (
                <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-4">
                    <Lock size={18} className="mt-0.5 shrink-0" />
                    <div className="text-sm">
                        <div className="font-semibold">Uploads are locked</div>
                        <div>The auditor hasn't uploaded the retail file yet. Once they do, your records will appear here and you'll be able to submit documents.</div>
                    </div>
                </div>
            )}
            {gateOpen === true && (
                <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-md px-3 py-2 inline-block">
                    Retail file received — uploads are open.
                </div>
            )}

            <div className="bg-white dark:bg-dark-card rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-slate-500 text-xs font-bold uppercase tracking-wider">
                            <tr>
                                <th className="p-4">Dealer Code</th>
                                <th className="p-4">Chassis</th>
                                <th className="p-4">Customer</th>
                                <th className="p-4">Model</th>
                                <th className="p-4">Status</th>
                                <th className="p-4 w-72">1st Lot Document</th>
                                <th className="p-4 w-72">Final Lot Document</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {loading ? (
                                <tr><td colSpan="7" className="p-8 text-center text-gray-500">Loading…</td></tr>
                            ) : records.length === 0 ? (
                                <tr><td colSpan="7" className="p-8 text-center text-gray-500">
                                    {gateOpen ? 'No records assigned to your dealer code yet.' : 'No records yet — waiting for auditor.'}
                                </td></tr>
                            ) : records.map((r) => (
                                <tr key={r._id} className="hover:bg-slate-50/60">
                                    <td className="p-4 font-mono text-xs">{r.dealerCode || '-'}</td>
                                    <td className="p-4 font-mono text-xs">{r.chasisNumber || '-'}</td>
                                    <td className="p-4">{r.customerName || '-'}</td>
                                    <td className="p-4">{r.model || '-'}</td>
                                    <td className="p-4"><StatusBadge status={r.status || 'Pending'} /></td>
                                    <td className="p-4 align-top">
                                        {gateOpen
                                            ? <DealerDocumentUpload record={r} lot="first" onUploaded={handleUploaded} />
                                            : <LockedCell />}
                                    </td>
                                    <td className="p-4 align-top">
                                        {gateOpen
                                            ? <DealerDocumentUpload record={r} lot="final" onUploaded={handleUploaded} />
                                            : <LockedCell />}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="p-4 border-t border-gray-100 flex justify-between items-center text-sm text-gray-500">
                    <span>Page {pagination.page || 1} of {pagination.totalPages || 1}</span>
                    <div className="flex gap-2">
                        <button disabled={(pagination.page || 1) <= 1} onClick={() => setParams(p => ({ ...p, page: p.page - 1 }))} className="p-2 border rounded hover:bg-gray-50 disabled:opacity-50"><ChevronLeft size={16} /></button>
                        <button disabled={(pagination.page || 1) >= (pagination.totalPages || 1)} onClick={() => setParams(p => ({ ...p, page: p.page + 1 }))} className="p-2 border rounded hover:bg-gray-50 disabled:opacity-50"><ChevronRight size={16} /></button>
                    </div>
                </div>
            </div>
        </div>
    );
};

const LockedCell = () => (
    <div className="flex items-center gap-2 text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-md px-3 py-2">
        <Lock size={14} /> Locked — awaiting auditor
    </div>
);

export default DealerUploadDataPage;
