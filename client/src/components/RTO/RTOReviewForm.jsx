import React, { useState, useEffect } from 'react';
import { createRTORecord, updateRTORecord } from '../../services/api';
import QueryStatusStepper from '../Common/QueryStatusStepper';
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

const RTOReviewForm = ({ record, onSuccess, onClose, isReadOnly = false, isAuditor = false, isDealer = false }) => {
    const initialState = {
        status: 'Pending for Submission',
        uploadData1stLot: '',
        uploadDataFinalLot: '',
        chasisNumber: '',
        customerName: '',
        dealerCode: '',
        dealerName: '',
        dealerCompanyName: '',
        outlet: '',
        model: '',
        variantDescription: '',
        manufacturerDate: '',
        my: '',
        vy: '',
        email: '',
        vehicleStatus: '',
        zone: '',
        deliveryToCustomer: '',
        deliveryMonth: '',
        deliveryYear: '',
        orderDate: '',
        asm: '',
        rtoRegistrationReceiptStatus: '',
        auditorRemarks1st: '',
        auditorRemarksFinal: '',
        dealerRemarks1st: '',
        dealerRemarksFinal: '',
        regnDate: '',
        registrationNumber: '',
        temporaryPermanent: '',
        retailClaim: '',
        retailTactical: '',
        loyaltyClaim: '',
        loyaltyAmount: '',
        corporateClaim: '',
        corporateAmount: '',
        exchangeClaim: '',
        exchangeAmount: '',
        othersClaim: '',
        otherClaimAmount: ''
    };

    const [formData, setFormData] = useState(initialState);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (record) {
            // Format dates for input type="date"
            const formatDate = (dateStr) => {
                if (!dateStr) return '';
                return new Date(dateStr).toISOString().split('T')[0];
            };

            setFormData({
                ...initialState,
                ...record,
                manufacturerDate: formatDate(record.manufacturerDate),
                deliveryToCustomer: formatDate(record.deliveryToCustomer),
                orderDate: formatDate(record.orderDate)
            });
        }
    }, [record]);

    const handleChange = (e) => {
        const { name, value, type } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === 'number' ? parseFloat(value) : value
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            if (record?._id) {
                await updateRTORecord(record._id, formData);
                toast.success('RTO Record updated successfully');
            } else {
                await createRTORecord(formData);
                toast.success('RTO Record created successfully');
            }
            onSuccess();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Operation failed');
        } finally {
            setLoading(false);
        }
    };

    const isFieldEditable = (name) => {
        if (!name) return false;
        const lowerName = name.toLowerCase();

        if (isDealer) {
            const dealerEditableFields = [
                'auditorremarks1st', 'auditorremarksfinal',
                'dealerremarks1st', 'dealerremarksfinal'
            ];
            return dealerEditableFields.includes(lowerName);
        }

        if (lowerName === 'dealerremarks1st' || lowerName === 'dealerremarksfinal') {
            return false;
        }
        return true;
    };

    const renderInput = (label, name, type = 'text', options = [], disableOverride = false) => {
        const isDisabled = disableOverride || isReadOnly || ((isAuditor || isDealer) && !isFieldEditable(name));
        const baseClasses = "w-full text-[13px] border border-gray-400 rounded-md px-2 py-1.5 bg-transparent text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#378895] focus:ring-1 focus:ring-[#378895] transition-all disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed disabled:border-gray-200";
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
                            disabled={isDisabled}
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
                        disabled={isDisabled}
                        placeholder={label.includes('Amount') ? 'Enter amount' : `Enter ${label.toLowerCase()}`}
                        className={baseClasses}
                    />
                )}
            </div>
        );
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col h-[70vh] w-full">
            {record && (
                <div className="pb-2 mb-2 border-b border-gray-100">
                    <QueryStatusStepper status={formData.status} type="rto" />
                </div>
            )}
            <div className="flex-1 overflow-y-auto pr-4 pb-4 space-y-2 custom-scrollbar">
                <Section title="RTO Record Details">
                    {renderInput('VY', 'vy')}
                    {renderInput('Customer Name', 'customerName')}
                    {renderInput('Chassis Number', 'chasisNumber')}
                    {renderInput('Email ID', 'email')}
                    {renderInput('Dealer Code', 'dealerCode')}
                    {renderInput('Vehicle Status', 'vehicleStatus')}
                    {renderInput('Dealer Name', 'dealerName')}
                    {renderInput('Outlet', 'outlet')}
                    {renderInput('Added User', 'addedUser', 'text', [], true)}
                    {renderInput('ID', '_id', 'text', [], true)}
                    {renderInput('ASM', 'asm')}
                    {renderInput('Delivery Year', 'deliveryYear', 'number')}
                    {renderInput('Added Time', 'createdAt', 'text', [], true)}
                    {renderInput('Manufacturing Date', 'manufacturerDate', 'date')}
                    {renderInput('Modified User', 'modifiedUser', 'text', [], true)}
                    {renderInput('Modified Time', 'updatedAt', 'text', [], true)}
                    {renderInput('Delivery to Customer', 'deliveryToCustomer', 'date')}
                    {renderInput('Zone', 'zone')}
                    {renderInput('MY', 'my')}
                    {renderInput('Delivery Month', 'deliveryMonth', 'number')}
                    {renderInput('Order Date', 'orderDate', 'date')}
                    {renderInput('Dealer Company Name', 'dealerCompanyName')}
                    {renderInput('Model', 'model')}
                    {renderInput('Regn Date', 'regnDate', 'date')}
                    {renderInput('Vehicle Number', 'registrationNumber')}
                </Section>

                <Section title="Remarks">
                    {renderInput('Dealer Remarks', 'dealerRemarks1st')}
                    {renderInput('Dealer Remarks Final Lot', 'dealerRemarksFinal')}
                </Section>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 bg-white shrink-0 mt-2">
                <button type="button" onClick={onClose} className="px-5 py-2 text-sm font-medium border border-gray-300 text-gray-700 rounded-sm hover:bg-gray-50 transition-colors">
                    {isReadOnly ? 'Close' : 'Cancel'}
                </button>
                {!isReadOnly && (
                    <button type="submit" disabled={loading} className="px-5 py-2 text-sm font-medium bg-[#378895] text-white rounded-sm hover:bg-[#2c6c77] disabled:bg-[#378895]/60 disabled:cursor-not-allowed transition-colors">
                        {loading ? 'Saving...' : 'Save Record'}
                    </button>
                )}
            </div>
        </form>
    );
};

export default RTOReviewForm;
