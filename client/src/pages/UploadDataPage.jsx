import React, { useState, useEffect } from 'react';
import { getSalesRecords, deleteSalesRecord, bulkDeleteSales, exportSalesRecordsRequest, getUploadGate } from '../services/api';
import Modal from '../components/Common/Modal';
import Loader from '../components/Common/Loader';
import UploadDataForm from '../components/UploadData/UploadDataForm';
import SalesImportModal from '../components/UploadData/SalesImportModal';
import AdvancedSearch from '../components/Dealers/AdvancedSearch';
import { Search, Plus, Trash2, Edit, ChevronLeft, ChevronRight, CheckSquare, Square, Upload, Download, ArrowDown, Lock, CheckCircle2 } from 'lucide-react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { useBrand } from '../context/BrandContext';
import { useAuth } from '../context/AuthContext';

const UploadDataPage = () => {
    const { brand } = useBrand();
    const { user } = useAuth();
    const role = (user?.role || '').toLowerCase();
    const isDealer = role === 'dealer';
    const [gateOpen, setGateOpen] = useState(null);
    const [records, setRecords] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isExporting, setIsExporting] = useState(false);
    const [params, setParams] = useState({ page: 1, limit: 10, search: '' });
    const [pagination, setPagination] = useState({});
    const [selectedIds, setSelectedIds] = useState([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isImportOpen, setIsImportOpen] = useState(false);
    const [editingRecord, setEditingRecord] = useState(null);



    const handleExport = async (format) => {
        try {
            setIsExporting(true);
            const queryParams = { ...params, format, brand };
            const response = await exportSalesRecordsRequest(queryParams);
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `sales_data_${brand}.${format}`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            toast.success('Export completed');
        } catch (error) {
            toast.error('Export failed');
        } finally {
            setIsExporting(false);
        }
    };

    useEffect(() => {
        fetchRecords();
    }, [params, brand]);

    useEffect(() => {
        let cancelled = false;
        getUploadGate()
            .then(({ data }) => { if (!cancelled) setGateOpen(!!data?.data?.retailMasterUploaded); })
            .catch(() => { if (!cancelled) setGateOpen(false); });
        return () => { cancelled = true; };
    }, []);

    const fetchRecords = async () => {
        setLoading(true);
        try {
            const { data } = await getSalesRecords({ ...params, brand });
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
            await deleteSalesRecord(id);
            toast.success('Record deleted');
            fetchRecords();
        } catch (error) { toast.error('Failed to delete'); }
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
            await bulkDeleteSales(selectedIds);
            toast.success('Records deleted');
            setSelectedIds([]);
            fetchRecords();
        } catch (error) {
            toast.error('Failed to delete records');
        }
    };

    const columns = [
        { label: 'Status', key: 'status' },
        { label: 'Added Time', key: 'addedTime' },
        { label: 'Chasis No', key: 'chasisNumber' },
        { label: 'Customer Name', key: 'customerName' },
        { label: 'Dealer Code', key: 'dealerCode' },
        { label: 'Dealer Name', key: 'dealerName' },
        { label: 'Company', key: 'dealerCompanyName' },
        { label: 'Outlet', key: 'outlet' },
        { label: 'Model', key: 'model' },
        { label: 'Upload Data', key: 'uploadData' },
        { label: 'Variant', key: 'variantDescription' },
        { label: 'Manuf. Date', key: 'manufacturerDate' },
        { label: 'MY', key: 'my' },
        { label: 'VY', key: 'vy' },
        { label: 'Vehicle Status', key: 'vehicleStatus' },
        { label: 'Zone', key: 'zone' },
        { label: 'Del. Date', key: 'deliveryToCustomer' },
        { label: 'Del. Month', key: 'deliveryMonth' },
        { label: 'Del. Year', key: 'deliveryYear' },
        { label: 'Order Date', key: 'orderDate' },
        { label: 'ASM', key: 'asm' },
        { label: 'Retail Claim', key: 'retailClaim' },
        { label: 'Ret. Tactical', key: 'retailTactical' },
        { label: 'Ret. Status', key: 'retailClaimStatus' },
        { label: 'Ret. Remarks 1', key: 'retailTacticalRemarks1st' },
        { label: 'Ret. Remarks Final', key: 'retailTacticalRemarksFinal' },
        { label: 'Loyalty Claim', key: 'loyaltyClaim' },
        { label: 'Loyalty Amt', key: 'loyaltyAmount' },
        { label: 'Loyalty Status', key: 'loyaltyClaimStatus' },
        { label: 'Loy. Remarks 1', key: 'loyaltyClaimRemarks1st' },
        { label: 'Loy. Remarks Final', key: 'loyaltyClaimRemarksFinal' },
        { label: 'Corp. Claim', key: 'corporateClaim' },
        { label: 'Corp. Type', key: 'corporateType' },
        { label: 'Corp. Reg Name', key: 'corporateRegisteredName' },
        { label: 'Corp. Amt', key: 'corporateAmount' },
        { label: 'Corp. Status', key: 'corporateClaimStatus' },
        { label: 'Corp. Remarks 1', key: 'corporateClaimRemarks1st' },
        { label: 'Corp. Remarks Final', key: 'corporateClaimRemarksFinal' },
        { label: 'Exch. Claim', key: 'exchangeClaim' },
        { label: 'Exch. Amt', key: 'exchangeAmount' },
        { label: 'Exch. Status', key: 'exchangeClaimStatus' },
        { label: 'Exch. Remarks 1', key: 'exchangeClaimRemarks1st' },
        { label: 'Exch. Remarks Final', key: 'exchangeClaimRemarksFinal' },
        { label: 'Other Claim', key: 'othersClaim' },
        { label: 'Other Type', key: 'otherClaimType' },
        { label: 'Other Amt', key: 'otherClaimAmount' },
        { label: 'Other Status', key: 'otherClaimStatus' },
        { label: 'Other Remarks 1', key: 'otherClaimRemarks1st' },
        { label: 'Other Remarks Final', key: 'otherClaimRemarksFinal' },
        { label: 'Dlr Remarks 1', key: 'dealerRemarks1st' },
        { label: 'Dlr Remarks Final', key: 'dealerRemarksFinal' },
        { label: 'Email', key: 'email' },
        { label: 'ID', key: 'customId' }
    ];

    return (
        <div className="space-y-6">
            {isExporting && <Loader fullScreen message="Preparing export..." />}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Upload Data</h1>
                    <p className="text-gray-500 text-sm">Manage and upload sales records</p>
                    {!isDealer && gateOpen === false && (
                        <p className="mt-1 text-xs text-amber-700 inline-flex items-center gap-1">
                            <Lock size={12} /> Dealer document uploads are locked until you import the retail file.
                        </p>
                    )}
                    {!isDealer && gateOpen === true && (
                        <p className="mt-1 text-xs text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 size={12} /> Dealer uploads enabled — retail file received.
                        </p>
                    )}
                </div>
                <div className="flex gap-3">
                    {selectedIds.length > 0 && (
                        <button
                            onClick={handleBulkDelete}
                            className="flex items-center gap-2 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors shadow-lg shadow-red-500/30"
                        >
                            <Trash2 size={18} /> Delete ({selectedIds.length})
                        </button>
                    )}
                    {!isDealer && (
                        <button
                            onClick={() => setIsImportOpen(true)}
                            className="flex items-center gap-2 px-4 py-2 dark:border-gray-700 bg-white dark:bg-dark-card rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-sm"
                        >
                            <Upload size={18} />
                            Import Retail File
                        </button>
                    )}
                    <div className="relative group z-50">
                        <button className="flex items-center gap-2 px-4 py-2 dark:border-gray-700 bg-white dark:bg-dark-card rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-sm">
                            <Download size={18} />
                            Export
                            <ArrowDown size={14} className="ml-1" />
                        </button>
                        <div className="absolute right-0 top-full pt-2 w-48 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 transform origin-top-right z-50">
                            <div className="bg-white dark:bg-dark-card border border-gray-100 dark:border-gray-700 rounded-xl shadow-xl p-1">
                                <button onClick={() => !isExporting && handleExport('xlsx')} className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded-lg flex items-center gap-2">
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
                        className="flex items-center gap-2 px-4 py-2 bg-[#1e293b] text-white rounded-lg hover:bg-[#165C40] transition-colors shadow-lg shadow-[#1e293b]/30"
                    >
                        <Plus size={18} /> Add Record
                    </button>
                </div>
            </div>

            <div className="bg-white dark:bg-dark-card p-4 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                <AdvancedSearch
                    fields={columns}
                    onSearch={(filters) => setParams({
                        page: 1,
                        limit: params.limit,
                        search: '',
                        ...filters
                    })}
                />
            </div>

            <div className="glass glass-dark rounded-3xl overflow-hidden shadow-xl border border-white/20">
                <div className="overflow-x-auto scrollbar-top">
                    <table className="w-full text-left border-collapse whitespace-nowrap">
                        <thead className="bg-slate-50/50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700">
                            <tr>
                                <th className="p-5">
                                    <input
                                        type="checkbox"
                                        className="w-4 h-4 rounded border-gray-300 text-violet-600 focus:ring-violet-500"
                                        checked={records.length > 0 && selectedIds.length === records.length}
                                        onChange={handleSelectAll}
                                    />
                                </th>
                                <th className="p-5">Actions</th>
                                {columns.map((col, i) => (
                                    <th key={i} className="p-5">{col.label}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white/40 dark:bg-slate-900/40 backdrop-blur-sm">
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
                                        className={`hover:bg-violet-50/50 dark:hover:bg-violet-900/10 transition-colors ${selectedIds.includes(record._id) ? 'bg-violet-50 dark:bg-violet-900/20' : ''}`}
                                    >
                                        <td className="p-5">
                                            <input
                                                type="checkbox"
                                                className="w-4 h-4 rounded border-gray-300 text-violet-600 focus:ring-violet-500"
                                                checked={selectedIds.includes(record._id)}
                                                onChange={() => handleSelectOne(record._id)}
                                            />
                                        </td>
                                        <td className="p-5 flex gap-2">
                                            <button onClick={() => { setEditingRecord(record); setIsFormOpen(true); }} className="text-slate-400 hover:text-violet-600"><Edit size={16} /></button>
                                            <button onClick={() => handleDelete(record._id)} className="text-slate-400 hover:text-red-600"><Trash2 size={16} /></button>
                                        </td>
                                        {columns.map((col, idx) => (
                                            <td key={idx} className="p-5 text-sm text-slate-600 dark:text-slate-300">
                                                {record[col.key] || '-'}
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

            <Modal isOpen={isFormOpen} onClose={() => setIsFormOpen(false)} title={editingRecord ? 'Edit Record' : 'Upload Data'} size="full">
                <UploadDataForm
                    record={editingRecord}
                    brand={brand}
                    onSuccess={() => { setIsFormOpen(false); fetchRecords(); }}
                    onClose={() => setIsFormOpen(false)}
                />
            </Modal>

            <Modal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} title={`Import Sales Data - ${brand}`}>
                <SalesImportModal
                    brand={brand}
                    onSuccess={() => {
                        setIsImportOpen(false);
                        fetchRecords();
                        getUploadGate()
                            .then(({ data }) => setGateOpen(!!data?.data?.retailMasterUploaded))
                            .catch(() => {});
                    }}
                    onClose={() => setIsImportOpen(false)}
                />
            </Modal>
        </div>
    );
};

export default UploadDataPage;
