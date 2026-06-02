import React, { useState, useEffect } from 'react';
import { getDealers, deleteDealer, bulkDelete, bulkUpdate, exportDealersRequest } from '../services/api';
import Modal from '../components/Common/Modal';
import DealerForm from '../components/Dealers/DealerForm';
import ImportModal from '../components/Dealers/ImportModal';
import AdvancedSearch from '../components/Dealers/AdvancedSearch';
import {
    Search, Plus, Filter, Download, Upload, MoreVertical,
    Trash2, Edit, ChevronLeft, ChevronRight, CheckSquare, Square,
    ArrowUpDown, ArrowUp, ArrowDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';

const DealersPage = () => {
    const [dealers, setDealers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [params, setParams] = useState({
        page: 1,
        limit: 10,
        search: '',
        region: '',
        status: '',
        sort: 'createdAt:desc'
    });
    const [pagination, setPagination] = useState({});
    const [selectedIds, setSelectedIds] = useState([]);

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isImportOpen, setIsImportOpen] = useState(false);
    const [editingDealer, setEditingDealer] = useState(null);

    useEffect(() => {
        fetchDealers();
    }, [params]);

    const fetchDealers = async () => {
        setLoading(true);
        try {
            const { data } = await getDealers(params);
            setDealers(data.data);
            setPagination(data.pagination);
        } catch (error) {
            toast.error('Failed to load dealers');
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Are you sure you want to delete this dealer?')) return;
        try {
            await deleteDealer(id);
            toast.success('Dealer deleted');
            fetchDealers();
        } catch (error) {
            toast.error('Deletion failed');
        }
    };

    const handleBulkDelete = async () => {
        if (!window.confirm(`Delete ${selectedIds.length} dealers?`)) return;
        try {
            await bulkDelete(selectedIds);
            toast.success('Dealers deleted');
            setSelectedIds([]);
            fetchDealers();
        } catch (error) {
            toast.error('Bulk deletion failed');
        }
    };

    const handleBulkStatus = async (status) => {
        try {
            await bulkUpdate(selectedIds, { status });
            toast.success('Dealers updated');
            setSelectedIds([]);
            fetchDealers();
        } catch (error) {
            toast.error('Update failed');
        }
    };

    const handleExport = async (format = 'xlsx') => {
        try {
            const queryParams = {
                search: params.search,
                region: params.region,
                status: params.status,
                format: format
            };

            const response = await exportDealersRequest(queryParams);

            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            const extension = format === 'pdf' ? 'pdf' : 'xlsx';
            link.setAttribute('download', `dealers_export.${extension}`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
            toast.success('Export started successfully');
        } catch (error) {
            console.error(error);
            toast.error('Failed to export dealers');
        }
    };

    const toggleSelectAll = () => {
        if (selectedIds.length === dealers.length) {
            setSelectedIds([]);
        } else {
            setSelectedIds(dealers.map(d => d._id));
        }
    };

    const toggleSelectOne = (id) => {
        if (selectedIds.includes(id)) {
            setSelectedIds(selectedIds.filter(i => i !== id));
        } else {
            setSelectedIds([...selectedIds, id]);
        }
    };

    const handleSort = (field) => {
        const currentSort = params.sort.split(':');
        let newOrder = 'asc';
        if (currentSort[0] === field && currentSort[1] === 'asc') newOrder = 'desc';
        setParams(prev => ({ ...prev, sort: `${field}:${newOrder}` }));
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Dealers</h1>
                    <p className="text-gray-500 text-sm">Manage your specific dealership network</p>
                </div>
                <div className="flex gap-3">
                    <button
                        onClick={() => setIsImportOpen(true)}
                        className="flex items-center gap-2 px-4 py-2 border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-sm"
                    >
                        <Upload size={18} />
                        Import
                    </button>
                    <div className="relative group z-50">
                        <button className="flex items-center gap-2 px-4 py-2 border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-sm">
                            <Download size={18} />
                            Export
                            <ArrowDown size={14} className="ml-1" />
                        </button>
                        <div className="absolute right-0 top-full pt-2 w-48 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 transform origin-top-right">
                            <div className="bg-white dark:bg-dark-card border border-gray-100 dark:border-gray-700 rounded-xl shadow-xl p-1">
                                <button onClick={() => handleExport('xlsx')} className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded-lg flex items-center gap-2">
                                    <span className="text-green-600">📊</span> Excel (.xlsx)
                                </button>
                                <button onClick={() => handleExport('pdf')} className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded-lg flex items-center gap-2">
                                    <span className="text-red-500">📄</span> PDF Document
                                </button>
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={() => { setEditingDealer(null); setIsFormOpen(true); }}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors shadow-lg shadow-primary-500/30"
                    >
                        <Plus size={18} />
                        Add Dealer
                    </button>
                </div>
            </div>

            <div className="bg-white dark:bg-dark-card p-4 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 flex flex-col md:flex-row gap-4 items-center">
                <div className="relative flex-1">
                    <AdvancedSearch
                        onSearch={(filters) => setParams({
                            page: 1,
                            limit: params.limit,
                            search: '',
                            region: '',
                            status: '',
                            sort: params.sort,
                            ...filters
                        })}
                    />
                </div>
                <div className="flex gap-3 w-full md:w-auto">
                    <select
                        className="px-4 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-bg focus:ring-2 focus:ring-primary-500 outline-none text-sm dark:text-gray-300"
                        value={params.status}
                        onChange={(e) => setParams(prev => ({ ...prev, status: e.target.value, page: 1 }))}
                    >
                        <option value="">All Status</option>
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Pending">Pending</option>
                    </select>
                    <select
                        className="px-4 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-bg focus:ring-2 focus:ring-primary-500 outline-none text-sm dark:text-gray-300"
                        value={params.region}
                        onChange={(e) => setParams(prev => ({ ...prev, region: e.target.value, page: 1 }))}
                    >
                        <option value="">All Regions</option>
                        {['North', 'South', 'East', 'West', 'Central'].map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                </div>
            </div>

            {selectedIds.length > 0 && (
                <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="flex items-center gap-4 p-3 bg-primary-50 dark:bg-primary-900/20 rounded-lg text-primary-700 dark:text-primary-300"
                >
                    <span className="font-semibold px-2">{selectedIds.length} selected</span>
                    <div className="h-4 w-px bg-primary-200 dark:bg-primary-700" />
                    <button onClick={() => handleBulkStatus('Active')} className="hover:text-primary-900 text-sm font-medium">Mark Active</button>
                    <button onClick={() => handleBulkStatus('Inactive')} className="hover:text-primary-900 text-sm font-medium">Mark Inactive</button>
                    <button onClick={handleBulkDelete} className="hover:text-red-700 text-red-600 text-sm font-medium ml-auto px-4">Delete Selected</button>
                </motion.div>
            )}

            <div className="glass glass-dark rounded-3xl overflow-hidden shadow-xl border border-white/20">
                <div className="overflow-x-auto scrollbar-top">
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50/50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700">
                            <tr>
                                <th className="p-5 w-14">
                                    <button onClick={toggleSelectAll} className="flex items-center text-slate-400 hover:text-violet-600 transition-colors">
                                        {selectedIds.length === dealers.length && dealers.length > 0 ? <CheckSquare size={18} /> : <Square size={18} />}
                                    </button>
                                </th>
                                {[
                                    { label: 'Dealer Name', key: 'dealerName' },
                                    { label: 'Dealer Code', key: 'dealerCode' },
                                    { label: 'Email ID', key: 'email' },
                                    { label: 'Region', key: 'region' },
                                    { label: 'Zone', key: 'zone' },
                                    { label: 'Marketing DAP', key: 'marketingDAP' },
                                    { label: 'DAP Start Date', key: 'dapStartDate' },
                                    { label: 'DAP End Date', key: 'dapEndDate' },
                                    { label: 'ASM', key: 'asm' },
                                    { label: 'Dealer Company Name', key: 'companyName' },
                                    { label: 'Actions', key: '' }
                                ].map((h, i) => (
                                    <th key={i} className="p-5 cursor-pointer hover:bg-white/50 dark:hover:bg-slate-700/50 transition-colors" onClick={() => h.key && handleSort(h.key)}>
                                        <div className="flex items-center gap-2 whitespace-nowrap">
                                            {h.label}
                                            {h.key && params.sort.includes(h.key) && (
                                                params.sort.includes('desc') ? <ArrowDown size={14} className="text-violet-500" /> : <></>)}
                                        </div>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white/40 dark:bg-slate-900/40 backdrop-blur-sm">
                            {loading ? (
                                <tr><td colSpan="11" className="p-8 text-center text-gray-500">Loading dealers...</td></tr>
                            ) : dealers.length === 0 ? (
                                <tr><td colSpan="11" className="p-8 text-center text-gray-500">No dealers found.</td></tr>
                            ) : (
                                dealers.map((dealer, index) => (
                                    <motion.tr
                                        key={dealer._id}
                                        initial={{ opacity: 0, x: -10 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: index * 0.05 }}
                                        className="hover:bg-violet-50/50 dark:hover:bg-violet-900/10 transition-colors group cursor-default"
                                    >
                                        <td className="p-5">
                                            <button onClick={() => toggleSelectOne(dealer._id)} className={`flex items-center transition-all ${selectedIds.includes(dealer._id) ? 'text-violet-600 scale-110' : 'text-slate-300 hover:text-slate-400'}`}>
                                                {selectedIds.includes(dealer._id) ? <CheckSquare size={18} /> : <Square size={18} />}
                                            </button>
                                        </td>
                                        <td className="p-5 font-medium text-slate-800 dark:text-white">
                                            {dealer.dealerName}
                                        </td>
                                        <td className="p-5">
                                            <span className="font-mono text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700">
                                                {dealer.dealerCode}
                                            </span>
                                        </td>
                                        <td className="p-5 text-sm text-slate-600 dark:text-slate-300">{dealer.email}</td>
                                        <td className="p-5 text-sm text-slate-600 dark:text-slate-300">{dealer.region}</td>
                                        <td className="p-5 text-sm text-slate-600 dark:text-slate-300">{dealer.zone || '-'}</td>
                                        <td className="p-5 text-sm text-slate-600 dark:text-slate-300">{dealer.marketingDAP || '-'}</td>
                                        <td className="p-5 text-sm text-slate-600 dark:text-slate-300 whitespace-nowrap">{dealer.dapStartDate ? new Date(dealer.dapStartDate).toLocaleDateString() : '-'}</td>
                                        <td className="p-5 text-sm text-slate-600 dark:text-slate-300 whitespace-nowrap">{dealer.dapEndDate ? new Date(dealer.dapEndDate).toLocaleDateString() : '-'}</td>
                                        <td className="p-5 text-sm text-slate-600 dark:text-slate-300">{dealer.asm || '-'}</td>
                                        <td className="p-5 text-sm text-slate-600 dark:text-slate-300">{dealer.companyName || '-'}</td>
                                        <td className="p-5">
                                            <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity translate-x-2 group-hover:translate-x-0 duration-300">
                                                <button
                                                    onClick={() => { setEditingDealer(dealer); setIsFormOpen(true); }}
                                                    className="p-2 bg-white dark:bg-slate-800 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-violet-600 hover:border-violet-200 transition-all"
                                                >
                                                    <Edit size={14} />
                                                </button>
                                                <button
                                                    onClick={() => handleDelete(dealer._id)}
                                                    className="p-2 bg-white dark:bg-slate-800 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-200 transition-all"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </td>
                                    </motion.tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="p-4 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between">
                    <span className="text-sm text-gray-500">
                        Page {pagination.page} of {pagination.totalPages || 1} ({pagination.total || 0} items)
                    </span>
                    <div className="flex gap-2">
                        <button
                            disabled={pagination.page <= 1}
                            onClick={() => setParams(prev => ({ ...prev, page: prev.page - 1 }))}
                            className="p-2 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <ChevronLeft size={16} />
                        </button>
                        <button
                            disabled={pagination.page >= pagination.totalPages}
                            onClick={() => setParams(prev => ({ ...prev, page: prev.page + 1 }))}
                            className="p-2 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <ChevronRight size={16} />
                        </button>
                    </div>
                </div>
            </div>

            <Modal
                isOpen={isFormOpen}
                onClose={() => setIsFormOpen(false)}
                title={editingDealer ? 'Edit Dealer' : 'Add New Dealer'}
            >
                <DealerForm
                    dealer={editingDealer}
                    onSuccess={() => { setIsFormOpen(false); fetchDealers(); }}
                    onClose={() => setIsFormOpen(false)}
                />
            </Modal>

            <Modal
                isOpen={isImportOpen}
                onClose={() => setIsImportOpen(false)}
                title="Import Dealers"
            >
                <ImportModal
                    onSuccess={() => { fetchDealers(); }}
                    onClose={() => setIsImportOpen(false)}
                />
            </Modal>
        </div>
    );
};

export default DealersPage;
