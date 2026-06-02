import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { listAuditors, createAuditor, resetAuditorPassword, deleteAuditor } from '../services/api';
import { Plus, Trash2, Key } from 'lucide-react';

const AuditorsPage = () => {
    const [auditors, setAuditors] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showCreate, setShowCreate] = useState(false);
    const [form, setForm] = useState({ username: '', password: '' });

    const reload = async () => {
        try {
            setLoading(true);
            const { data } = await listAuditors();
            setAuditors(data.data || []);
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to load auditors');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { reload(); }, []);

    const handleCreate = async (e) => {
        e.preventDefault();
        try {
            await createAuditor(form);
            toast.success(`Auditor "${form.username}" created`);
            setForm({ username: '', password: '' });
            setShowCreate(false);
            reload();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Create failed');
        }
    };

    const handleResetPassword = async (id, username) => {
        const password = window.prompt(`Set new password for ${username}:`);
        if (!password) return;
        try {
            await resetAuditorPassword(id, password);
            toast.success('Password reset');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Reset failed');
        }
    };

    const handleDelete = async (id, username) => {
        if (!window.confirm(`Delete auditor "${username}"? This cannot be undone.`)) return;
        try {
            await deleteAuditor(id);
            toast.success('Auditor deleted');
            reload();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Delete failed');
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900">Auditors</h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Auditors review uploaded documents and run QA. They cannot upload data or delete records.
                    </p>
                </div>
                <button
                    onClick={() => setShowCreate(true)}
                    className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700"
                >
                    <Plus size={16} /> Add Auditor
                </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-left">
                        <tr>
                            <th className="px-4 py-2 font-medium">Username</th>
                            <th className="px-4 py-2 font-medium">Created</th>
                            <th className="px-4 py-2 font-medium text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {loading ? (
                            <tr><td colSpan="3" className="px-4 py-8 text-center text-slate-500">Loading…</td></tr>
                        ) : auditors.length === 0 ? (
                            <tr><td colSpan="3" className="px-4 py-8 text-center text-slate-500">No auditors yet. Click "Add Auditor" to create one.</td></tr>
                        ) : auditors.map((a) => (
                            <tr key={a._id} className="hover:bg-slate-50">
                                <td className="px-4 py-2 font-medium text-slate-900">{a.username}</td>
                                <td className="px-4 py-2 text-slate-500">{new Date(a.createdAt).toLocaleDateString()}</td>
                                <td className="px-4 py-2 text-right">
                                    <button
                                        onClick={() => handleResetPassword(a._id, a.username)}
                                        title="Reset password"
                                        className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                                    >
                                        <Key size={14} /> Reset
                                    </button>
                                    <button
                                        onClick={() => handleDelete(a._id, a.username)}
                                        title="Delete auditor"
                                        className="inline-flex items-center gap-1 px-2 py-1 text-xs text-rose-600 hover:text-rose-700 ml-2"
                                    >
                                        <Trash2 size={14} /> Delete
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {showCreate && (
                <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
                    <form
                        onSubmit={handleCreate}
                        className="bg-white p-6 rounded-lg shadow-lg w-full max-w-sm space-y-4"
                    >
                        <h2 className="text-lg font-semibold text-slate-900">Add Auditor</h2>
                        <div>
                            <label className="block text-sm text-slate-700 mb-1">Username</label>
                            <input
                                type="text"
                                required
                                value={form.username}
                                onChange={(e) => setForm({ ...form, username: e.target.value })}
                                className="w-full px-3 py-2 border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-brand-500"
                            />
                        </div>
                        <div>
                            <label className="block text-sm text-slate-700 mb-1">Password</label>
                            <input
                                type="password"
                                required
                                minLength={8}
                                value={form.password}
                                onChange={(e) => setForm({ ...form, password: e.target.value })}
                                className="w-full px-3 py-2 border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-brand-500"
                            />
                            <p className="text-xs text-slate-500 mt-1">At least 8 characters.</p>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <button
                                type="button"
                                onClick={() => setShowCreate(false)}
                                className="px-3 py-2 text-sm text-slate-600 hover:text-slate-900"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="px-3 py-2 bg-brand-600 text-white text-sm rounded hover:bg-brand-700"
                            >
                                Create
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default AuditorsPage;
