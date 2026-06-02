import React, { useState, useEffect } from 'react';
import { getSalesRecords, deleteSalesRecord, bulkDeleteSales, exportSalesRecordsRequest, createSalesRecord, importSalesRecords } from '../services/api';
import { io } from "socket.io-client";
import Modal from '../components/Common/Modal';
import FirstLotReviewForm from '../components/FirstLotReview/FirstLotReviewForm';
import SalesImportModal from '../components/UploadData/SalesImportModal';
import AdvancedSearch from '../components/Dealers/AdvancedSearch';
import StatusBadge from '../components/Common/StatusBadge';
import DoubleScrollbar from '../components/Common/DoubleScrollbar';
import { Plus, Trash2, Edit, ChevronLeft, ChevronRight, Upload, Download, ArrowDown, Search, Menu, Copy, Printer, FileSpreadsheet, Check, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { useBrand } from '../context/BrandContext';
import { getDocumentViewUrl, approveFirstLot, rejectFirstLot } from '../services/api';
import StatusProgressBar from '../components/Common/StatusProgressBar';
import RecordDetailDrawer from '../components/Common/RecordDetailDrawer';

const FirstLotReviewPage = () => {
    const { brand } = useBrand(); // Get active brand
    const [records, setRecords] = useState([]);
    const [selectedRecord, setSelectedRecord] = useState(null);
    const [loading, setLoading] = useState(true);
    const [params, setParams] = useState({ page: 1, limit: 100, search: '' });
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
            const statusFilter = ['Pending for Submission', 'Under 1st Lot Review'].join(',');
            const queryParams = { ...params, format, brand, status: statusFilter }; // Include brand and status in export
            if (selectedIds.length > 0) {
                queryParams.ids = selectedIds.join(',');
            }
            const response = await exportSalesRecordsRequest(queryParams);
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `1st_lot_review_${brand}.${format}`);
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
    }, [params, brand]); // Refetch when brand changes

    // Real-time Updates Listener

    useEffect(() => {
        const API_URL = import.meta.env.VITE_EC2_API
            ? `${import.meta.env.VITE_EC2_API.trim()}:5000/api cursor-pointer`
            : (import.meta.env.VITE_API_URL || 'http://localhost:5000/api');
        const SOCKET_URL = API_URL.replace('/api', '');
        const socket = io(SOCKET_URL);

        // Listen for brand-specific updates
        const eventName = `${brand.toLowerCase()}:record:update`;

        socket.on(eventName, (data) => {
            // Only update if the record fits our current view (e.g. status filter)
            // Ideally we check if the status matches, but for simplicity we can just update/add/remove
            const { operation, recordId, fullDocument } = data;

            setRecords(prevRecords => {
                if (operation === 'insert') {
                    // Start of list, but check strictly for duplicates first
                    if (prevRecords.some(r => r._id === recordId)) {
                        return prevRecords.map(r => r._id === recordId ? { ...r, ...fullDocument } : r);
                    }
                    return [fullDocument, ...prevRecords];
                }
                else if (operation === 'update' || operation === 'replace') {
                    // Update existing
                    return prevRecords.map(r => r._id === recordId ? { ...r, ...fullDocument } : r);
                }
                else if (operation === 'delete') {
                    // Remove
                    return prevRecords.filter(r => r._id !== recordId);
                }
                return prevRecords;
            });
        });

        // Optional: Show toast for feedback
        // toast.success(`Record updated: ${operation}`);


        return () => socket.disconnect();
    }, [brand]);

    const fetchRecords = async () => {
        setLoading(true);
        try {
            const statusFilter = ['Pending for Submission', 'Under 1st Lot Review'].join(',');
            const { data } = await getSalesRecords({
                ...params,
                brand,
                status: statusFilter
            });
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
                    return await createSalesRecord(newRecord);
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
            await bulkDeleteSales(selectedIds);
            toast.success('Records deleted');
            setSelectedIds([]);
            fetchRecords();
        } catch (error) {
            toast.error('Failed to delete records');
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
        { label: 'Upload Document - 1st Lot', key: 'uploadData1stLot' },
        { label: 'Added Time', key: 'uploadedAt' },
        { label: 'Chasis Number', key: 'chasisNumber' },
        { label: 'Customer Name', key: 'customerName' },
        { label: 'KYC', key: 'kycStatus' },
        { label: 'DAN', key: 'danStatus' },
        { label: 'Tax Invoice', key: 'taxInvoiceStatus' },
        { label: 'Vehicle Verification', key: 'vehicle_verification' },
        { label: 'Dealer Code', key: 'dealerCode' },
        { label: 'Dealer Name', key: 'dealerName' },
        { label: 'Dealer Company', key: 'dealerCompanyName' },
        { label: 'Outlet', key: 'outlet' },
        { label: 'Model', key: 'model' },
        { label: 'Variant Description', key: 'variantDescription' },
        { label: 'Manufacturer Date', key: 'manufacturerDate' },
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
        { label: 'Retail Tactical', key: 'retailTactical' },
        { label: 'Retail Claim Status', key: 'retailClaimStatus' },
        { label: 'Retail Claim Remarks (1st Lot)', key: 'retailTacticalRemarks1st' },
        { label: 'Retail Claim Remarks (Final Lot)', key: 'retailTacticalRemarksFinal' },
        { label: 'Loyalty Claim', key: 'loyaltyClaim' },
        { label: 'Loyalty Amount', key: 'loyaltyAmount' },
        { label: 'Loyalty Claim Status', key: 'loyaltyClaimStatus' },
        { label: 'Loyalty Claim Remarks (1st Lot)', key: 'loyaltyClaimRemarks1st' },
        { label: 'Loyalty Claim Remarks (Final Lot)', key: 'loyaltyClaimRemarksFinal' },
        { label: 'Corporate Claim', key: 'corporateClaim' },
        { label: 'Corporate Type', key: 'corporateType' },
        { label: 'Corporate Registered Name', key: 'corporateRegisteredName' },
        { label: 'Corporate Amount', key: 'corporateAmount' },
        { label: 'Corporate Claim Status', key: 'corporateClaimStatus' },
        { label: 'Corporate Claim Remarks (1st Lot)', key: 'corporateClaimRemarks1st' },
        { label: 'Corporate Claim Remarks (Final Lot)', key: 'corporateClaimRemarksFinal' },
        { label: 'Exchange Claim', key: 'exchangeClaim' },
        { label: 'Exchange Amount', key: 'exchangeAmount' },
        { label: 'Exchange Claim Status', key: 'exchangeClaimStatus' },
        { label: 'Exchange Claim Remarks (1st Lot)', key: 'exchangeClaimRemarks1st' },
        { label: 'Exchange Claim Remarks (Final Lot)', key: 'exchangeClaimRemarksFinal' },
        { label: 'Others Claim', key: 'othersClaim' },
        { label: 'Other Claim Type', key: 'otherClaimType' },
        { label: 'Other Claim Amount', key: 'otherClaimAmount' },
        { label: 'Other Claim Status', key: 'otherClaimStatus' },
        { label: 'Other Claim Remarks (1st Lot)', key: 'otherClaimRemarks1st' },
        { label: 'Other Claim Remarks (Final Lot)', key: 'otherClaimRemarksFinal' },
        { label: 'Dealer Remarks (1st Lot)', key: 'dealerRemarks1st' },
        { label: 'Dealer Remarks (Final Lot)', key: 'dealerRemarksFinal' },
    ];

    // ---------------- KYC ----------------
    const getKYCStatus = (record) => {
        if (record.customer_verification === "pending") return "Pending";

        const ext = record.extracted_data || {};
        const kyc = [];

        if (ext.aadhaar_col?.aadhaar_provided) kyc.push("Aadhaar");
        if (ext.pan_col?.pan_provided) kyc.push("PAN");
        if (ext.dl_col?.dl_provided) kyc.push("DL");

        return kyc.length ? kyc.join(", ") : "Absent";
    };

    const getKYCColor = (record) => {
        if (record.customer_verification === "valid") return "text-green-600";
        if (record.customer_verification === "pending") return "text-yellow-600";
        return "text-red-600";
    };

    // ---------------- DAN ----------------
    const getDanStatus = (record) => {
        if (record.document_verification === "pending") return "Pending";

        const dan = record.extracted_data?.dan || {};
        const stamp = dan.dealer_stamp_present ? "Present" : "Absent";
        const sign = dan.customer_signature_present ? "Present" : "Absent";

        return (
            <div className="flex flex-col">
                <span>Stamp - {stamp}</span>
                <span>Sign - {sign}</span>
            </div>
        );
    };

    const getDanColor = (record) => {
        if (record.document_verification === "pending") return "text-yellow-600";

        const dan = record.extracted_data?.dan;
        const valid = dan?.dealer_stamp_present && dan?.customer_signature_present;

        return valid ? "text-green-600" : "text-red-600";
    };

    // ---------------- TAX INVOICE ----------------
    const getTaxInvoiceStatus = (record) => {
        if (record.document_verification === "pending") return "Pending";

        const tax = record.extracted_data?.tax_invoice || {};
        const stamp = tax.dealer_stamp_present ? "Present" : "Absent";
        const sign = tax.customer_signature_present ? "Present" : "Absent";

        return (
            <div className="flex flex-col">
                <span>Stamp - {stamp}</span>
                <span>Sign - {sign}</span>
            </div>
        );
    };

    const getTaxInvoiceColor = (record) => {
        if (record.document_verification === "pending") return "text-yellow-600";

        const tax = record.extracted_data?.tax_invoice;
        const valid = tax?.dealer_stamp_present && tax?.customer_signature_present;

        return valid ? "text-green-600" : "text-red-600";
    };

    // ---------------- VEHICLE ----------------
    const getVehicleStatus = (record) => {
        if (record.vehicle_verification === "pending") return "Pending";
        if (record.vehicle_verification === "valid") return "Verified";
        return "Inconsistent";
    };

    const getVehicleColor = (record) => {
        if (record.vehicle_verification === "pending") return "text-yellow-600";
        if (record.vehicle_verification === "valid") return "text-green-600";
        return "text-red-600";
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Admin - 1st Lot Review</h1>
                    <p className="text-gray-500 text-sm">Review 1st Lot claims and details</p>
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

                    {(brand === 'AUDI' || brand === 'SKODA') ? (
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
                                onClick={() => {
                                    setEditingRecord(null);
                                    setIsFormOpen(true);
                                }}
                                className="flex items-center gap-2 px-4 py-2 bg-[#1e293b] text-white rounded-lg hover:bg-[#165C40] transition-colors shadow-lg shadow-[#1e293b]/30"
                            >
                                <Plus size={18} />
                                Add Record
                            </button>

                        </>
                    )}
                </div>
            </div>

            {showSearch && (
                <div className="bg-white dark:bg-dark-card p-4 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700">
                    <AdvancedSearch
                        fields={columns}
                        onSearch={(filters) => {
                            const newParams = { page: 1, limit: params.limit, search: '', ...filters };
                            setParams(newParams);
                        }}
                    />
                </div>
            )}

            <div className={`${(brand === 'AUDI' || brand === 'SKODA') ? 'bg-white shadow-none' : 'glass glass-dark rounded-3xl shadow-xl border border-white/20'} overflow-hidden`}>
                <DoubleScrollbar>
                    <table className="w-full text-left border-collapse whitespace-nowrap">
                        <thead className={(brand === 'AUDI' || brand === 'SKODA')
                            ? "bg-white text-gray-800 text-xs font-bold uppercase border-b border-gray-100"
                            : "bg-slate-50/50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700"
                        }>
                            <tr>
                                <th className={(brand === 'AUDI' || brand === 'SKODA') ? "py-4 px-2 font-bold uppercase min-w-[250px] max-w-[250px] w-[250px] break-words whitespace-normal " : "p-5"}>
                                    <input
                                        type="checkbox"
                                        className="w-4 h-4 rounded border-gray-300 text-violet-600 focus:ring-violet-500"
                                        checked={records.length > 0 && selectedIds.length === records.length}
                                        onChange={handleSelectAll}
                                    />
                                </th>
                                <th className={(brand === 'AUDI' || brand === 'SKODA') ? "py-4 px-2 font-bold uppercase min-w-[250px] max-w-[250px] w-[250px] break-words whitespace-normal " : "p-5"}>Actions</th>
                                {columns.map((col, i) => (
                                    <th key={i} className={(brand === 'AUDI' || brand === 'SKODA') ? "py-4 px-2 font-bold uppercase min-w-[250px] max-w-[250px] w-[250px] break-words whitespace-normal " : "p-5"}>{col.label}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className={(brand === 'AUDI' || brand === 'SKODA')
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
                                        className={(brand === 'AUDI' || brand === 'SKODA')
                                            ? `border-b border-gray-50 hover:bg-gray-50/50 transition-colors ${selectedIds.includes(record._id) ? 'bg-gray-50' : ''} cursor-pointer`
                                            : `hover:bg-violet-50/50 dark:hover:bg-violet-900/10 transition-colors ${selectedIds.includes(record._id) ? 'bg-violet-50 dark:bg-violet-900/20' : ''} cursor-pointer`
                                        }
                                    >
                                        <td className={(brand === 'AUDI' || brand === 'SKODA') ? "py-4 px-2 align-top min-w-[250px] max-w-[250px] w-[250px] break-words whitespace-normal " : "p-5"}>
                                            <input
                                                type="checkbox"
                                                className="w-4 h-4 rounded border-gray-300 text-violet-600 focus:ring-violet-500"
                                                checked={selectedIds.includes(record._id)}
                                                onChange={() => handleSelectOne(record._id)}
                                            />
                                        </td>
                                        <td className="py-4 px-2 align-top min-w-[250px] max-w-[250px] w-[250px] break-words whitespace-normal">
                                            <div className="flex gap-2 items-center">
                                                <button
                                                    onClick={() => { setEditingRecord(record); setIsFormOpen(true); }}
                                                    className="text-slate-400 hover:text-violet-600"
                                                >
                                                    <Edit size={16} />
                                                </button>

                                                <button
                                                    onClick={() => handleDelete(record._id)}
                                                    className="text-slate-400 hover:text-red-600"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        </td>
                                        {columns.map((col, idx) => (
                                            <td key={idx} className={(brand === 'AUDI' || brand === 'SKODA') ? "py-4 px-2 text-gray-600 align-top min-w-[250px] max-w-[250px] w-[250px] break-words whitespace-normal " : "p-5 text-sm text-slate-600 dark:text-slate-300"}>
                                                {
                                                
                                                col.key === 'status' ? (<StatusBadge status={record.status || 'Pending'} />) : col.key === 'uploadData1stLot' && record[col.key] ? (
                                                    <div className="flex items-center gap-3">
                                                        <button
                                                            onClick={async () => {
                                                                try {
                                                                    const { data } = await getDocumentViewUrl(record._id);
                                                                    window.open(data.data.url, '_blank');
                                                                } catch (error) {
                                                                    toast.error('Failed to open document');
                                                                }
                                                            }}
                                                            className="text-[#cbd5e1] hover:underline text-sm cursor-pointer"
                                                        >
                                                            View
                                                        </button>
                                                        {record.status === 'Under 1st Lot Review' && (
                                                            <div className="flex items-center gap-1">
                                                                <button
                                                                    onClick={async () => {
                                                                        if (window.confirm('Accept this document? Status will change to Final Processing Done.')) {
                                                                            try {
                                                                                await approveFirstLot(record._id, 'Accepted via Icon');
                                                                                toast.success('Accepted successfully');
                                                                                fetchRecords();
                                                                            } catch (err) {
                                                                                toast.error('Failed to accept');
                                                                            }
                                                                        }
                                                                    }}
                                                                    className="text-green-500 hover:text-green-700 p-1"
                                                                    title="Accept (Final Processing Done)"
                                                                >
                                                                    <Check size={18} strokeWidth={3} />
                                                                </button>
                                                                <button
                                                                    onClick={async () => {
                                                                        const reason = window.prompt('Enter rejection reason:');
                                                                        if (reason) {
                                                                            try {
                                                                                await rejectFirstLot(record._id, reason);
                                                                                toast.success('Rejected successfully');
                                                                                fetchRecords();
                                                                            } catch (err) {
                                                                                toast.error('Failed to reject');
                                                                            }
                                                                        }
                                                                    }}
                                                                    className="text-red-500 hover:text-red-700 p-1"
                                                                    title="Reject (Processed 1st Lot)"
                                                                >
                                                                    <X size={18} strokeWidth={3} />
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : col.key === 'deliveryMonth' ? (
                                                    !isNaN(parseInt(record[col.key])) && parseInt(record[col.key]) >= 1 && parseInt(record[col.key]) <= 12 
                                                        ? new Date(2000, parseInt(record[col.key]) - 1, 1).toLocaleString('default', { month: 'long' }) 
                                                        : (record[col.key] || '-')
                                                ) : col.key === 'deliveryMonth' ? (
                                                    !isNaN(parseInt(record[col.key])) && parseInt(record[col.key]) >= 1 && parseInt(record[col.key]) <= 12 ? new Date(2000, parseInt(record[col.key]) - 1, 1).toLocaleString('default', { month: 'long' }) : (record[col.key] || '-')
                                                ) : col.key === 'uploadedAt' ? (
                                                    record[col.key] ? new Date(record[col.key]).toLocaleString('en-GB', {
                                                        day: '2-digit',
                                                        month: 'short',
                                                        year: 'numeric',
                                                        hour: '2-digit',
                                                        minute: '2-digit',
                                                        second: '2-digit',
                                                        hour12: false
                                                    }).replace(/ /g, '-').replace(',', '') : '-'
                                                ) : col.key === 'kycStatus' ? (
                                                    <span className={getKYCColor(record)}>
                                                        {getKYCStatus(record)}
                                                    </span>
                                                ) : col.key === 'danStatus' ? (
                                                    <span className={getDanColor(record)}>
                                                        {getDanStatus(record)}
                                                    </span>
                                                ) : col.key === 'taxInvoiceStatus' ? (
                                                    <span className={getTaxInvoiceColor(record)}>
                                                        {getTaxInvoiceStatus(record)}
                                                    </span>
                                                ) : col.key === 'vehicle_verification' ? (
                                                    <span className={getVehicleColor(record)}>
                                                        {getVehicleStatus(record)}
                                                    </span>
                                                ) : (
                                                    ["retailClaimStatus", "loyaltyClaimStatus", "corporateClaimStatus", "exchangeClaimStatus", "otherClaimStatus"].includes(col.key)
                                                        ? (record[col.key] || 'No claim')
                                                        : ["retailTactical", "loyaltyAmount", "corporateAmount", "exchangeAmount", "otherClaimAmount"].includes(col.key)
                                                            ? (record[col.key] !== undefined && record[col.key] !== null && record[col.key] !== '' ? record[col.key] : '0')
                                                            : (record[col.key] || '-')
                                                )}
                                            </td>
                                        ))}
                                    </motion.tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </DoubleScrollbar>
                <div className="p-4 border-t border-gray-100 dark:border-gray-700 flex justify-between items-center text-sm text-gray-500">
                    <span>Page {pagination.page} of {pagination.totalPages || 1}</span>
                    <div className="flex gap-2">
                        <button disabled={pagination.page <= 1} onClick={() => setParams(p => ({ ...p, page: p.page - 1 }))} className="p-2 border rounded hover:bg-gray-50 disabled:opacity-50"><ChevronLeft size={16} /></button>
                        <button disabled={pagination.page >= pagination.totalPages} onClick={() => setParams(p => ({ ...p, page: p.page + 1 }))} className="p-2 border rounded hover:bg-gray-50 disabled:opacity-50"><ChevronRight size={16} /></button>
                    </div>
                </div>
            </div>

            <Modal isOpen={isFormOpen} onClose={() => setIsFormOpen(false)} title={editingRecord ? 'Edit 1st Lot Record' : 'Add 1st Lot Record'} size="full">
                <FirstLotReviewForm
                    record={editingRecord}
                    brand={brand} // Pass brand
                    onSuccess={() => { setIsFormOpen(false); fetchRecords(); }}
                    onClose={() => setIsFormOpen(false)}
                />
            </Modal>

            <Modal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} title={`Import 1st Lot Data - ${brand}`}>
                <SalesImportModal
                    brand={brand} // Pass brand
                    importFunction={importSalesRecords}
                    onSuccess={() => { setIsImportOpen(false); fetchRecords(); }}
                    onClose={() => setIsImportOpen(false)}
                />
            </Modal>
        
            {/* Record Detail Drawer */}
            {selectedRecord && (
                <RecordDetailDrawer
                    record={selectedRecord}
                    onClose={() => setSelectedRecord(null)}
                />
            )}
        </div>
    );
};

export default FirstLotReviewPage;
