import React, { useState, useEffect } from 'react';
import { createDealer, updateDealer } from '../../services/api';
import toast from 'react-hot-toast';
import { Mail, Calendar } from 'lucide-react';

const DealerForm = ({ dealer, onSuccess, onClose }) => {
    const [formData, setFormData] = useState({
        dealerCode: '',
        dealerName: '',
        companyName: '',
        region: '',
        zone: '',
        asm: '',
        email: '',
        reminderEmail1: '',
        reminderEmail2: '',
        reminderEmail3: '',
        reminderEmail4: '',
        reminderEmail5: '',
        marketingDAP: 'No',
        dapStartDate: '',
        dapEndDate: '',
        status: 'Active'
    });
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (dealer) {
            const formatDate = (dateString) => {
                if (!dateString) return '';
                return new Date(dateString).toISOString().split('T')[0];
            };

            setFormData({
                ...dealer,
                dapStartDate: formatDate(dealer.dapStartDate),
                dapEndDate: formatDate(dealer.dapEndDate),
                marketingDAP: dealer.marketingDAP || 'No'
            });
        }
    }, [dealer]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const submitData = { ...formData };
            if (dealer) {
                await updateDealer(dealer._id, submitData);
                toast.success('Dealer updated successfully');
            } else {
                await createDealer(submitData);
                toast.success('Dealer added successfully');
            }
            onSuccess();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Something went wrong');
        } finally {
            setLoading(false);
        }
    };

    const handleReset = () => {
        if (!dealer) {
            setFormData({
                dealerCode: '',
                dealerName: '',
                companyName: '',
                region: '',
                zone: '',
                asm: '',
                email: '',
                reminderEmail1: '',
                reminderEmail2: '',
                reminderEmail3: '',
                reminderEmail4: '',
                reminderEmail5: '',
                marketingDAP: 'No',
                dapStartDate: '',
                dapEndDate: '',
                status: 'Active'
            });
        }
    };

    const inputClass = "w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-dark-bg focus:ring-1 focus:ring-pink-500 focus:border-pink-500 outline-none transition-all dark:text-white text-sm";
    const labelClass = "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1";

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                        <label className={labelClass}>Dealer Code</label>
                        <input
                            type="text"
                            name="dealerCode"
                            value={formData.dealerCode}
                            onChange={handleChange}
                            className={`${inputClass} border-pink-500`}
                            required
                            disabled={!!dealer}
                        />
                    </div>
                    <div>
                        <label className={labelClass}>Dealer Name</label>
                        <input
                            type="text"
                            name="dealerName"
                            value={formData.dealerName}
                            onChange={handleChange}
                            className={inputClass}
                            required
                        />
                    </div>
                    <div>
                        <label className={labelClass}>Dealer Company Name</label>
                        <input
                            type="text"
                            name="companyName"
                            value={formData.companyName}
                            onChange={handleChange}
                            className={inputClass}
                        />
                    </div>
                    <div>
                        <label className={labelClass}>Region</label>
                        <input
                            type="text"
                            name="region"
                            value={formData.region}
                            onChange={handleChange}
                            className={inputClass}
                        />
                    </div>
                    <div>
                        <label className={labelClass}>Zone</label>
                        <input
                            type="text"
                            name="zone"
                            value={formData.zone}
                            onChange={handleChange}
                            className={inputClass}
                        />
                    </div>
                    <div>
                        <label className={labelClass}>ASM</label>
                        <input
                            type="text"
                            name="asm"
                            value={formData.asm}
                            onChange={handleChange}
                            className={inputClass}
                        />
                    </div>
                    <div className="md:col-span-2 lg:col-span-2">
                        <label className={labelClass}>Email ID</label>
                        <div className="relative">
                            <input
                                type="email"
                                name="email"
                                value={formData.email}
                                onChange={handleChange}
                                className={`${inputClass} pr-10`}
                                required
                            />
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
                                <Mail size={16} />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="pt-2">
                    <label className="block text-sm font-medium text-gray-900 dark:text-white mb-3">Email Id's to send reminder email-</label>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pl-1">
                        {[1, 2, 3, 4, 5].map((num) => (
                            <div key={num} className="grid grid-cols-[100px_1fr] items-center gap-4">
                                <label className="text-sm text-gray-600 dark:text-gray-400">Email ID - {num}</label>
                                <div className="relative">
                                    <input
                                        type="email"
                                        name={`reminderEmail${num}`}
                                        value={formData[`reminderEmail${num}`]}
                                        onChange={handleChange}
                                        className={`${inputClass} pr-10`}
                                    />
                                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
                                        <Mail size={16} />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="pt-2">
                    <div className="grid grid-cols-[120px_1fr] items-start gap-4">
                        <label className={labelClass}>Marketing DAP</label>
                        <div className="space-y-2">
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="radio"
                                    name="marketingDAP"
                                    value="Yes"
                                    checked={formData.marketingDAP === 'Yes'}
                                    onChange={handleChange}
                                    className="w-4 h-4 text-pink-600 border-gray-300 focus:ring-pink-500"
                                />
                                <span className="text-sm text-gray-700 dark:text-gray-300">Yes</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="radio"
                                    name="marketingDAP"
                                    value="No"
                                    checked={formData.marketingDAP === 'No'}
                                    onChange={handleChange}
                                    className="w-4 h-4 text-pink-600 border-gray-300 focus:ring-pink-500"
                                />
                                <span className="text-sm text-gray-700 dark:text-gray-300">No</span>
                            </label>
                        </div>
                    </div>
                </div>

                <div className="space-y-4 pt-2">
                    <div className="grid grid-cols-[120px_1fr] items-center gap-4">
                        <label className={labelClass}>DAP Start Date</label>
                        <div className="relative w-full">
                            <input
                                type="date"
                                name="dapStartDate"
                                value={formData.dapStartDate}
                                onChange={handleChange}
                                className={inputClass}
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-[120px_1fr] items-center gap-4">
                        <label className={labelClass}>DAP End Date</label>
                        <div className="relative w-full">
                            <input
                                type="date"
                                name="dapEndDate"
                                value={formData.dapEndDate}
                                onChange={handleChange}
                                className={inputClass}
                            />
                        </div>
                    </div>
                </div>
            </div>

            <div className="flex justify-center gap-3 pt-6 border-t border-gray-100 dark:border-gray-700">
                <button
                    type="submit"
                    disabled={loading}
                    className="px-8 py-2 bg-pink-500 hover:bg-pink-600 text-white rounded-md font-medium transition-colors shadow-lg shadow-pink-500/30 disabled:opacity-70"
                >
                    Submit
                </button>
                <button
                    type="button"
                    onClick={handleReset}
                    className="px-8 py-2 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 rounded-md font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                    Reset
                </button>
            </div>
        </form>
    );
};

export default DealerForm;
