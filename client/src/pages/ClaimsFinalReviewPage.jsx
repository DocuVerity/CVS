import React, { useState, useEffect } from 'react';
import { getClaimsRecords, deleteClaimsRecord, bulkDeleteClaims, exportClaimsRecordsRequest, createClaimsRecord, updateClaimsRecord, importClaimsRecords } from '../services/api';
import Modal from '../components/Common/Modal';
import FinalReviewForm from '../components/FinalReview/FinalReviewForm';
import FinalReviewImportModal from '../components/UploadData/FinalReviewImportModal';
import AdvancedSearch from '../components/Dealers/AdvancedSearch';
import StatusBadge from '../components/Common/StatusBadge';
import { Plus, Trash2, Edit, ChevronLeft, ChevronRight, Upload, Download, ArrowDown, Search, Menu, Copy, Printer, FileSpreadsheet } from 'lucide-react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { useBrand } from '../context/BrandContext';

const ClaimsFinalReviewPage = () => {
    const { brand } = useBrand();
    const [records, setRecords] = useState([]);
    const [loading, setLoading] = useState(true);
    const [params, setParams] = useState({ page: 1, limit: 10, search: '' });
    const [pagination, setPagination] = useState({});
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isImportOpen, setIsImportOpen] = useState(false);
    const [editingRecord, setEditingRecord] = useState(null);
    const [selectedIds, setSelectedIds] = useState([]);
    const [showExportMenu, setShowExportMenu] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [showSearch, setShowSearch] = useState(false);

    const handleExport = async (format) => {
        try {
            setIsExporting(true);
            const queryParams = { ...params, format, brand };
            if (selectedIds.length > 0) {
                queryParams.ids = selectedIds.join(',');
            }
            const response = await exportClaimsRecordsRequest(queryParams);
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `claims_final_review_${brand}.${format}`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            setShowExportMenu(false);
        } catch (error) {
            toast.error('Export failed');
        } finally {
            setIsExporting(false);
        }
    };

    useEffect(() => {
        fetchRecords();
    }, [params, brand]);

    const fetchRecords = async () => {
        setLoading(true);
        try {
            const { data } = await getClaimsRecords({ ...params, brand });
            setRecords(data.data);
            setPagination(data.pagination);
        } catch (error) {
            toast.error('Failed to load data');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this record?')) return;
        try {
            await deleteClaimsRecord(id);
            toast.success('Record deleted');
            fetchRecords();
        } catch (error) { toast.error('Failed to delete'); }
    };

    const handleDuplicate = async () => {
        if (selectedIds.length === 0) return;
        if (!window.confirm(`Duplicate ${selectedIds.length} records?`)) return;

        try {
            setLoading(true);
            const promises = selectedIds.map(async (id) => {
                const record = records.find(r => r._id === id);
                if (record) {
                    const { _id, createdAt, updatedAt, __v, ...newRecord } = record;
                    newRecord.chasisNumber = `${newRecord.chasisNumber}-COPY-${Math.floor(Math.random() * 1000)}`;
                    return await createClaimsRecord(newRecord);
                }
            });

            await Promise.all(promises);
            toast.success('Records duplicated successfully');
            setSelectedIds([]);
            fetchRecords();
        } catch (error) {
            console.error(error);
            toast.error('Failed to duplicate records');
        } finally {
            setLoading(false);
        }
    };

    const handleSelectAll = (e) => {
        if (e.target.checked) {
            setSelectedIds(records.map(r => r._id));
        } else {
            setSelectedIds([]);
        }
    };

    const handleSelectOne = (id) => {
        if (selectedIds.includes(id)) {
            setSelectedIds(selectedIds.filter(sid => sid !== id));
        } else {
            setSelectedIds([...selectedIds, id]);
        }
    };

    const handleBulkDelete = async () => {
        if (!selectedIds.length) return;
        if (!window.confirm(`Delete ${selectedIds.length} records?`)) return;

        try {
            await bulkDeleteClaims(selectedIds);
            toast.success('Records deleted');
            setSelectedIds([]);
            fetchRecords();
        } catch (error) {
            toast.error('Failed to delete records');
        }
    };

        const handleFormSubmit = async (formData, recordId) => {
        const payload = { ...formData, brand };
        if (recordId) {
            await updateClaimsRecord(recordId, payload);
        } else {
            await createClaimsRecord(payload);
        }
    };

    const columns = [
        {
            label: 'Status', key: 'status', options: [
                'Pending for Submission',
                'Under 1st Lot Review',
                'Processed 1st Lot - Submission Pending',
                'Under Final Review',
                'Final Processing Done',
                'Time Barred'
            ]
        },
        { label: 'Upload Doc - 1st Lot', key: 'uploadData1stLot' },
        { label: 'Upload Doc - Final Lot', key: 'uploadDataFinalLot' },
        { label: 'Added Time', key: 'addedTime' },
        { label: 'Chasis Number', key: 'chasisNumber' },
        { label: 'Customer Name', key: 'customerName' },
        { label: 'Dealer Code', key: 'dealerCode' },
        { label: 'Dealer Name', key: 'dealerName' },
        { label: 'Dealer Company', key: 'dealerCompanyName' },
        { label: 'Outlet', key: 'outlet' },
        { label: 'Model', key: 'model' },
        { label: 'Variant Desc', key: 'variantDescription' },
        { label: 'Manuf. Date', key: 'manufacturerDate' },
        { label: 'MY', key: 'my' },
        { label: 'VY', key: 'vy' },
        { label: 'Vehicle Status', key: 'vehicleStatus' },
        { label: 'Zone', key: 'zone' },
        { label: 'Delivery to Customer', key: 'deliveryToCustomer' },
        { label: 'Delivery Month', key: 'deliveryMonth' },
        { label: 'Delivery Year', key: 'deliveryYear' },
        { label: 'Order Date', key: 'orderDate' },
        { label: 'ASM', key: 'asm' },
        { label: 'Retail Claim', key: 'retailClaim' },
        { label: 'Ret. Tactical', key: 'retailTactical' },
        { label: 'Ret. Status', key: 'retailClaimStatus' },
        { label: 'Ret. Remarks 1', key: 'retailTacticalRemarks1st' },
        { label: 'Ret. Remarks Final', key: 'retailTacticalRemarksFinal' },
        { label: 'Loyalty Claim', key: 'loyaltyClaim' },
        { label: 'Loyalty Amt', key: 'loyaltyAmount' },
        { label: 'Loy. Status', key: 'loyaltyClaimStatus' },
        { label: 'Loy. Remarks 1', key: 'loyaltyClaimRemarks1st' },
        { label: 'Loy. Remarks Final', key: 'loyaltyClaimRemarksFinal' },
        { label: 'Corp. Claim', key: 'corporateClaim' },
        { label: 'Corp. Type', key: 'corporateType' },
        { label: 'Corp. Name', key: 'corporateRegisteredName' },
        { label: 'Corp. Amt', key: 'corporateAmount' },
        { label: 'Corp. Status', key: 'corporateClaimStatus' },
        { label: 'Corp. Remarks 1', key: 'corporateClaimRemarks1st' },
        { label: 'Corp. Remarks Final', key: 'corporateClaimRemarksFinal' },
        { label: 'Exch. Claim', key: 'exchangeClaim' },
        { label: 'Exch. Amount', key: 'exchangeAmount' },
        { label: 'Exch. Status', key: 'exchangeClaimStatus' },
        { label: 'Exch. Remarks 1', key: 'exchangeClaimRemarks1st' },
        { label: 'Exch. Remarks Final', key: 'exchangeClaimRemarksFinal' },
        { label: 'Others Claim', key: 'othersClaim' },
        { label: 'Other Type', key: 'otherClaimType' },
        { label: 'Other Amt', key: 'otherClaimAmount' },
        { label: 'Other Status', key: 'otherClaimStatus' },
        { label: 'Other Remarks 1', key: 'otherClaimRemarks1st' },
        { label: 'Other Remarks Final', key: 'otherClaimRemarksFinal' },
        { label: 'Dlr Remarks 1', key: 'dealerRemarks1st' },
        { label: 'Dlr Remarks Final', key: 'dealerRemarksFinal' },
    ];

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Claims - Final Review</h1>
                    <p className="text-gray-500 text-sm">Review Claims - Final Lot and details</p>
                </div>
                <div className="flex gap-3 items-center">
                    {selectedIds.length > 0 && (
                        <div className="flex bg-white shadow-lg rounded-lg border border-gray-100 p-1 gap-1">
                            {selectedIds.length === 1 && (
                                <button
                                    onClick={() => {
                                        const record = records.find(r => r._id === selectedIds[0]);
                                        if (record) {
                                            setEditingRecord(record);
                                            setIsFormOpen(true);
                                        }
                                    }}
                                    className="p-2 text-blue-600 hover:bg-blue-50 rounded-md transition-colors tooltip"
                                    title="Edit"
                                >
                                    <Edit size={18} />
                                </button>
                            )}

                            <button
                                onClick={handleDuplicate}
                                className="p-2 text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors"
                                title="Duplicate"
                            >
                                <Copy size={18} />
                            </button>

                            <button
                                onClick={() => !isExporting && handleExport('pdf')}
                                className="p-2 text-purple-600 hover:bg-purple-50 rounded-md transition-colors"
                                title="Print / Export PDF"
                            >
                                {isExporting ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current" /> : <Printer size={18} />}
                            </button>

                            <button
                                disabled={isExporting} onClick={() => !isExporting && handleExport('xlsx')}
                                className="p-2 text-green-600 hover:bg-green-50 rounded-md transition-colors"
                                title="Export Excel"
                            >
                                {isExporting ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current" /> : <><FileSpreadsheet size={18} /></>}
                            </button>

                            <div className="w-px bg-gray-200 my-1"></div>

                            <button
                                onClick={handleBulkDelete}
                                className="p-2 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                                title="Delete"
                            >
                                <Trash2 size={18} />
                            </button>
                        </div>
                    )}

                    {brand === 'AUDI' ? (
                        <>
                            <button
                                onClick={() => setShowSearch(!showSearch)}
                                className="text-gray-600 hover:text-black transition-colors p-2"
                            >
                                <Search size={22} strokeWidth={2} />
                            </button>

                            <button
                                onClick={() => { setEditingRecord(null); setIsFormOpen(true); }}
                                className="bg-[#1e293b] hover:bg-[#1e293b]/90 text-white rounded-md p-1.5 transition-colors"
                            >
                                <Plus size={20} />
                            </button>

                            <div className="relative">
                                <button
                                    onClick={() => !isExporting && setShowExportMenu(!showExportMenu)}
                                    className="text-gray-600 hover:text-black transition-colors p-2"
                                >
                                    <Menu size={22} strokeWidth={2} />
                                </button>

                                {showExportMenu && (
                                    <div className="absolute right-0 top-full mt-2 w-48 bg-white border border-gray-100 rounded-xl shadow-xl p-1 z-50">
                                        <button
                                            onClick={() => { setIsImportOpen(true); setShowExportMenu(false); }}
                                            className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded-lg flex items-center gap-2"
                                        >
                                            <Upload size={16} /> Import
                                        </button>
                                        <button
                                            onClick={() => !isExporting && handleExport('xlsx')}
                                            className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded-lg flex items-center gap-2"
                                        >
                                            {isExporting ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current" /> : <><span className="text-green-600">📊</span> Excel</>}
                                        </button>
                                        <button
                                            onClick={() => !isExporting && handleExport('pdf')}
                                            className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded-lg flex items-center gap-2"
                                        >
                                            {isExporting ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current" /> : <><span className="text-red-500">📄</span> PDF</>}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <>
                            <button
                                onClick={() => setIsImportOpen(true)}
                                className="flex items-center gap-2 px-4 py-2 bg-indigo-500 text-white rounded-lg hover:bg-indigo-600 transition-colors shadow-lg shadow-indigo-500/30"
                            >
                                <Upload size={18} /> Import
                            </button>
                            <div className="relative group z-50">
                                <button className="flex items-center gap-2 px-4 py-2 dark:border-gray-700 bg-white dark:bg-dark-card rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-sm">
                                    <Download size={18} />
                                    Export
                                    <ArrowDown size={14} className="ml-1" />
                                </button>
                                <div className="absolute right-0 top-full pt-2 w-48 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 transform origin-top-right z-50">
                                    <div className="bg-white dark:bg-dark-card border border-gray-100 dark:border-gray-700 rounded-xl shadow-xl p-1">
                                        <button disabled={isExporting} onClick={() => !isExporting && handleExport('xlsx')} className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded-lg flex items-center gap-2">
                                            {isExporting ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current" /> : <><span className="text-green-600">📊</span> Excel (.xlsx)</>}
                                        </button>
                                        <button onClick={() => !isExporting && handleExport('pdf')} className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded-lg flex items-center gap-2">
                                            {isExporting ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current" /> : <><span className="text-red-500">📄</span> PDF Document</>}
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <button
                                onClick={() => { setEditingRecord(null); setIsFormOpen(true); }}
                                className="flex items-center gap-2 px-4 py-2 bg-[#1e293b] text-white rounded-lg hover:bg-[#1e293b]/90 transition-colors shadow-lg shadow-[#1e293b]/30"
                            >
                                <Plus size={18} /> Add Record
                            </button>
                        </>
                    )}
                </div>
            </div>

            {(!brand || brand !== 'AUDI' || showSearch) && (
                <div className="bg-white dark:bg-dark-card p-4 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                    <AdvancedSearch
                        fields={columns}
                        onSearch={(filters) => {
                            const newParams = {
                                page: 1,
                                limit: params.limit,
                                search: '',
                                ...filters
                            };
                            setParams(newParams);
                        }}
                    />
                </div>
            )}

            <div className={`${brand === 'AUDI' ? 'bg-white shadow-none' : 'glass glass-dark rounded-3xl shadow-xl border border-white/20'} overflow-hidden`}>
                <div className="overflow-x-auto scrollbar-top">
                    <table className="w-full text-left border-collapse whitespace-nowrap">
                        <thead className={brand === 'AUDI'
                            ? "bg-white text-gray-800 text-sm font-normal border-b border-gray-100"
                            : "bg-slate-50/50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700"
                        }>
                            <tr>
                                <th className={brand === 'AUDI' ? "py-4 px-2 font-medium" : "p-5"}>
                                    <input
                                        type="checkbox"
                                        className="w-4 h-4 rounded border-gray-300 text-violet-600 focus:ring-violet-500"
                                        checked={records.length > 0 && selectedIds.length === records.length}
                                        onChange={handleSelectAll}
                                    />
                                </th>
                                <th className={brand === 'AUDI' ? "py-4 px-2 font-medium" : "p-5"}>Actions</th>
                                {columns.map((col, i) => (
                                    <th key={i} className={brand === 'AUDI' ? "py-4 px-2 font-medium" : "p-5"}>{col.label}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className={brand === 'AUDI'
                            ? "text-sm bg-white"
                            : "divide-y divide-slate-100 dark:divide-slate-800 bg-white/40 dark:bg-slate-900/40 backdrop-blur-sm"
                        }>
                            {loading ? (
                                <tr><td colSpan="100%" className="p-8 text-center text-gray-500">Loading...</td></tr>
                            ) : records.length === 0 ? (
                                <tr><td colSpan="100%" className="p-8 text-center text-gray-500">No records found.</td></tr>
                            ) : (
                                records.map((record, i) => (
                                    <motion.tr
                                        key={record._id}
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        className={brand === 'AUDI'
                                            ? `border-b border-gray-50 hover:bg-gray-50/50 transition-colors ${selectedIds.includes(record._id) ? 'bg-gray-50' : ''}`
                                            : `hover:bg-violet-50/50 dark:hover:bg-violet-900/10 transition-colors ${selectedIds.includes(record._id) ? 'bg-violet-50 dark:bg-violet-900/20' : ''}`
                                        }
                                    >
                                        <td className={brand === 'AUDI' ? "py-4 px-2 align-top" : "p-5"}>
                                            <input
                                                type="checkbox"
                                                className="w-4 h-4 rounded border-gray-300 text-violet-600 focus:ring-violet-500"
                                                checked={selectedIds.includes(record._id)}
                                                onChange={() => handleSelectOne(record._id)}
                                            />
                                        </td>
                                        <td className={brand === 'AUDI' ? "py-4 px-2 align-top flex gap-2" : "p-5 flex gap-2"}>
                                            <button onClick={() => { setEditingRecord(record); setIsFormOpen(true); }} className="text-slate-400 hover:text-violet-600"><Edit size={16} /></button>
                                            <button onClick={() => handleDelete(record._id)} className="text-slate-400 hover:text-red-600"><Trash2 size={16} /></button>
                                        </td>
                                        {columns.map((col, idx) => (
                                            <td key={idx} className={brand === 'AUDI' ? "py-4 px-2 text-gray-600 align-top" : "p-5 text-sm text-slate-600 dark:text-slate-300"}>
                                                {col.key === 'status' ? (
                                                    <StatusBadge status={record[col.key]} />
                                                ) : (
                                                    <span className={
                                                        (col.key === 'uploadData1stLot' || col.key === 'uploadDataFinalLot')
                                                            ? 'text-red-600 font-medium'
                                                            : ''
                                                    }>
                                                        {record[col.key] || '-'}
                                                    </span>
                                                )}
                                            </td>
                                        ))}
                                    </motion.tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                <div className="p-4 border-t border-gray-100 dark:border-gray-700 flex justify-between items-center text-sm text-gray-500">
                    <span>Page {pagination.page} of {pagination.totalPages || 1}</span>
                    <div className="flex gap-2">
                        <button disabled={pagination.page <= 1} onClick={() => setParams(p => ({ ...p, page: p.page - 1 }))} className="p-2 border rounded hover:bg-gray-50 disabled:opacity-50"><ChevronLeft size={16} /></button>
                        <button disabled={pagination.page >= pagination.totalPages} onClick={() => setParams(p => ({ ...p, page: p.page + 1 }))} className="p-2 border rounded hover:bg-gray-50 disabled:opacity-50"><ChevronRight size={16} /></button>
                    </div>
                </div>
            </div>

            <Modal isOpen={isFormOpen} onClose={() => setIsFormOpen(false)} title={editingRecord ? 'Edit Claims - Final Review Record' : 'Add Claims - Final Review Record'} size="full">
                <FinalReviewForm
                    record={editingRecord}
                    onSuccess={() => { setIsFormOpen(false); fetchRecords(); }}
                    onClose={() => setIsFormOpen(false)}
                    onSubmit={handleFormSubmit}
                />
            </Modal>


            <Modal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} title="Import Claims - Final Review Data">
                <FinalReviewImportModal
                    importFunction={importClaimsRecords}
                    onSuccess={() => { setIsImportOpen(false); fetchRecords(); }}
                    onClose={() => setIsImportOpen(false)}
                />
            </Modal>
        </div>
    );
};

export default ClaimsFinalReviewPage;
