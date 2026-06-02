import React, { useState, useEffect } from 'react';
import { createSalesRecord, updateSalesRecord } from '../../services/api';
import toast from 'react-hot-toast';

const Section = ({ title, children }) => (
    <div className="mb-8">
        <h3 className="text-[16px] font-normal text-[#378895] mb-2">{title}</h3>
        <div className="h-px bg-gray-100 w-full mb-4"></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-8 gap-y-6">
            {children}
        </div>
    </div>
);

const UploadDataForm = ({ record, onSuccess, onClose, brand }) => {
    const [formData, setFormData] = useState({
        brand: brand || '',
        status: 'Pending',
        addedTime: '',
        chasisNumber: '',
        customerName: '',
        dealerCode: '',
        dealerName: '',
        dealerCompanyName: '',
        outlet: '',
        model: '',
        uploadData: '',
        variantDescription: '',
        manufacturerDate: '',
        my: '',
        vy: '',
        vehicleStatus: '',
        zone: '',
        deliveryToCustomer: '',
        deliveryMonth: '',
        deliveryYear: '',
        orderDate: '',
        asm: '',
        retailClaim: '',
        retailTactical: '',
        retailClaimStatus: '',
        retailTacticalRemarks1st: '',
        retailTacticalRemarksFinal: '',
        loyaltyClaim: '',
        loyaltyAmount: 0,
        loyaltyClaimStatus: '',
        loyaltyClaimRemarks1st: '',
        loyaltyClaimRemarksFinal: '',
        corporateClaim: '',
        corporateType: '',
        corporateRegisteredName: '',
        corporateAmount: 0,
        corporateClaimStatus: '',
        corporateClaimRemarks1st: '',
        corporateClaimRemarksFinal: '',
        exchangeClaim: '',
        exchangeAmount: 0,
        exchangeClaimStatus: '',
        exchangeClaimRemarks1st: '',
        exchangeClaimRemarksFinal: '',
        othersClaim: '',
        otherClaimType: '',
        otherClaimAmount: 0,
        otherClaimStatus: '',
        otherClaimRemarks1st: '',
        otherClaimRemarksFinal: '',
        dealerRemarks1st: '',
        dealerRemarksFinal: '',
        email: '',
        customId: ''
    });
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (record) {
            const formatDate = (dateString) => {
                if (!dateString) return '';
                return new Date(dateString).toISOString().split('T')[0];
            };
            setFormData({
                ...record,
                addedTime: formatDate(record.addedTime),
                manufacturerDate: formatDate(record.manufacturerDate),
                deliveryToCustomer: formatDate(record.deliveryToCustomer),
                orderDate: formatDate(record.orderDate),
            });
        } else if (brand) {
            setFormData(prev => ({ ...prev, brand }));
        }
    }, [record, brand]);


    const handleChange = (e) => {
        const { name, value, type } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === 'number' ? (name === 'retailTacticalAmount' ? Math.round(parseFloat(value) || 0) : parseFloat(value)) : value
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            if (record) {
                await updateSalesRecord(record._id, formData);
                toast.success('Record updated');
            } else {
                await createSalesRecord(formData);
                toast.success('Record created');
            }
            onSuccess();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Error occurred');
        } finally {
            setLoading(false);
        }
    };

    const renderInput = (label, name, type = 'text', options = []) => {
        const baseClasses =
"w-full text-[13px] border border-gray-400 rounded-md px-2 py-1.5 bg-transparent text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#378895] focus:ring-1 focus:ring-[#378895] transition-all disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed disabled:border-gray-200";

        return (
            <div className="space-y-1 flex flex-col justify-end">
                <label className="text-[13px] font-normal text-gray-500 tracking-wide block truncate" title={label}>
                    {label}
                </label>
                {type === 'select' ? (
                    <div className="relative">
                        <select
                            name={name}
                            value={formData[name] || ''}
                            onChange={handleChange}
                            className={`${baseClasses} appearance-none pr-8 cursor-pointer`}
                        >
                            <option value="" disabled className="text-gray-400">Select...</option>
                            {options.map(opt => <option key={opt} value={opt} className="text-gray-800">{opt}</option>)}
                        </select>
                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-500">
                            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M19 9l-7 7-7-7"></path></svg>
                        </div>
                    </div>
                ) : (
                    <input
                        type={type}
                        name={name}
                        value={formData[name] || ''}
                        onChange={handleChange}
                        placeholder={label.includes('Amount') ? 'Enter amount' : `Enter ${label.toLowerCase()}`}
                        className={baseClasses}
                    />
                )}
            </div>
        );
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col h-[70vh] w-full">
            <div className="flex-1 overflow-y-auto pr-4 pb-4 space-y-2 custom-scrollbar">
                <Section title="Vehicle Information">
                    {renderInput('Status', 'status')}
                    {renderInput('Added Time', 'addedTime', 'date')}
                    {renderInput('Chassis Number', 'chasisNumber')}
                    {renderInput('Customer Name', 'customerName')}
                    {renderInput('Dealer Code', 'dealerCode')}
                    {renderInput('Dealer Name', 'dealerName')}
                    {renderInput('Dealer Company Name', 'dealerCompanyName')}
                    {renderInput('Outlet', 'outlet')}
                    {renderInput('Model', 'model')}
                    {renderInput('Upload Level', 'uploadData')}
                    {renderInput('Variant Description', 'variantDescription')}
                    {renderInput('Manufacturer Date', 'manufacturerDate', 'date')}
                    {renderInput('MY', 'my')}
                    {renderInput('VY', 'vy')}
                    {renderInput('Vehicle Status', 'vehicleStatus')}
                    {renderInput('Zone', 'zone')}
                    {renderInput('Delivery to Customer', 'deliveryToCustomer', 'date')}
                    {renderInput('Delivery Month', 'deliveryMonth')}
                    {renderInput('Delivery Year', 'deliveryYear')}
                    {renderInput('Order Date', 'orderDate', 'date')}
                    {renderInput('ASM', 'asm')}
                </Section>

                <Section title="Retail Claims">
                    {renderInput('Retail Claim Amount', 'retailClaimAmount', 'number')}
                    {renderInput('Retail Amount', 'retailTacticalAmount', 'number')}
                    {renderInput('Retail Claim Status', 'retailClaimStatus')}
                    {renderInput('Retail Tactical Remarks (1st)', 'retailTacticalRemarks1st')}
                    {renderInput('Retail Tactical Remarks (Final)', 'retailTacticalRemarksFinal')}
                </Section>

                <Section title="Loyalty Claims">
                    {renderInput('Loyalty Claim', 'loyaltyClaim')}
                    {renderInput('Loyalty Amount', 'loyaltyAmount', 'number')}
                    {renderInput('Loyalty Claim Status', 'loyaltyClaimStatus')}
                    {renderInput('Loyalty Claim Remarks (1st)', 'loyaltyClaimRemarks1st')}
                    {renderInput('Loyalty Claim Remarks (Final)', 'loyaltyClaimRemarksFinal')}
                </Section>

                <Section title="Corporate Claims">
                    {renderInput('Corporate Claim', 'corporateClaim')}
                    {renderInput('Corporate Type', 'corporateType')}
                    {renderInput('Corporate Reg. Name', 'corporateRegisteredName')}
                    {renderInput('Corporate Amount', 'corporateAmount', 'number')}
                    {renderInput('Corporate Claim Status', 'corporateClaimStatus')}
                    {renderInput('Corp. Remarks (1st)', 'corporateClaimRemarks1st')}
                    {renderInput('Corp. Remarks (Final)', 'corporateClaimRemarksFinal')}
                </Section>

                <Section title="Exchange Claims">
                    {renderInput('Exchange Claim', 'exchangeClaim')}
                    {renderInput('Exchange Amount', 'exchangeAmount', 'number')}
                    {renderInput('Exchange Claim Status', 'exchangeClaimStatus')}
                    {renderInput('Exchange Remarks (1st)', 'exchangeClaimRemarks1st')}
                    {renderInput('Exchange Remarks (Final)', 'exchangeClaimRemarksFinal')}
                </Section>

                <Section title="Other Claims">
                    {renderInput('Others Claim', 'othersClaim')}
                    {renderInput('Other Claim Type', 'otherClaimType')}
                    {renderInput('Other Claim Amount', 'otherClaimAmount', 'number')}
                    {renderInput('Other Claim Status', 'otherClaimStatus')}
                    {renderInput('Other Claim Remarks (1st)', 'otherClaimRemarks1st')}
                    {renderInput('Other Claim Remarks (Final)', 'otherClaimRemarksFinal')}
                </Section>

                <Section title="Final Remarks">
                    {renderInput('Dealer Remarks (1st)', 'dealerRemarks1st')}
                    {renderInput('Dealer Remarks (Final)', 'dealerRemarksFinal')}
                    {renderInput('Email', 'email')}
                    {renderInput('ID', 'customId')}
                </Section>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 bg-white shrink-0 mt-2">
                <button type="button" onClick={onClose} className="px-5 py-2 text-sm font-medium border border-gray-300 text-gray-700 rounded-sm hover:bg-gray-50 transition-colors">
                    Cancel
                </button>
                <button type="submit" disabled={loading} className="px-5 py-2 text-sm font-medium bg-[#378895] text-white rounded-sm hover:bg-[#2c6c77] disabled:bg-[#378895]/60 disabled:cursor-not-allowed transition-colors">
                    {loading ? 'Saving...' : 'Save Record'}
                </button>
            </div>
        </form>
    );
};

export default UploadDataForm;
