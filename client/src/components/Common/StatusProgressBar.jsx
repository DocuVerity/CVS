import React from 'react';
import { ProgressWithLabel } from '../ui/progress-bar';

export const getProgressData = (status) => {
    const normalizedStatus = status ? status.toLowerCase() : '';
    switch (normalizedStatus) {
        case 'pending for submission': return { value: 10, label: status, colorFrom: 'from-gray-400', colorTo: 'to-gray-500' };
        case 'under 1st lot review': return { value: 25, label: status, colorFrom: 'from-blue-400', colorTo: 'to-blue-600' };
        case 'processed 1st lot':
        case 'processed 1st lot - submission pending': return { value: 40, label: status, colorFrom: 'from-indigo-400', colorTo: 'to-indigo-600' };
        case 'approved - first lot': return { value: 50, label: status, colorFrom: 'from-green-400', colorTo: 'to-green-500' };
        case 'rejected - second lot pending': return { value: 30, label: status, colorFrom: 'from-red-400', colorTo: 'to-red-600' };
        case 'under second lot review': return { value: 60, label: status, colorFrom: 'from-blue-500', colorTo: 'to-blue-700' };
        case 'under final review': return { value: 75, label: status, colorFrom: 'from-purple-400', colorTo: 'to-purple-600' };
        case 'final processing done':
        case 'rto - final processing done':
        case 'accepted via icon':
            return {
                value: 100,
                colorFrom: 'from-green-500',
                colorTo: 'to-green-700',
                label: 'Final Processing Done'
            };
        case 'approved': return { value: 100, label: status, colorFrom: 'from-green-500', colorTo: 'to-green-700' };
        case 'rto - rejected':
        case 'rejected via icon':
        case 'rejected':
            return {
                value: 100,
                colorFrom: 'from-red-400',
                colorTo: 'to-red-600',
                label: 'Rejected'
            };
        case 'time barred':
        case 'time barred - second lot':
            return {
                value: 100,
                colorFrom: 'from-gray-800',
                colorTo: 'to-black',
                label: 'Time Barred'
            };
        default: return { value: 0, label: status || 'Unknown', colorFrom: 'from-gray-200', colorTo: 'to-gray-300' };
    }
};

const StatusProgressBar = ({ status, className = "" }) => {
    const data = getProgressData(status);
    return (
        <ProgressWithLabel
            value={data.value}
            label={data.label}
            colorFrom={data.colorFrom}
            colorTo={data.colorTo}
            duration={1000}
            className={className}
        />
    );
};

export default StatusProgressBar;