import React from 'react';

const statusConfig = {
    'Pending for Submission': {
        bg: 'bg-yellow-100',
        text: 'text-yellow-800',
        border: 'border-yellow-300',
        icon: '⏳'
    },
    'Under 1st Lot Review': {
        bg: 'bg-blue-100',
        text: 'text-blue-800',
        border: 'border-blue-300',
        icon: '📋'
    },
    'Processed 1st Lot - Submission Pending': {
        bg: 'bg-pink-100',
        text: 'text-pink-800',
        border: 'border-pink-300',
        icon: '⏸️'
    },
    'Under Final Review': {
        bg: 'bg-indigo-100',
        text: 'text-indigo-800',
        border: 'border-indigo-300',
        icon: '🔍'
    },
    'Final Processing Done': {
        bg: 'bg-green-100',
        text: 'text-green-800',
        border: 'border-green-300',
        icon: '✅'
    },
    'Time Barred': {
        bg: 'bg-red-100',
        text: 'text-red-800',
        border: 'border-red-300',
        icon: '🚫'
    }
};

const StatusBadge = ({ status, showIcon = true, className = '' }) => {
    const config = statusConfig[status] || {
        bg: 'bg-gray-100',
        text: 'text-gray-800',
        border: 'border-gray-300',
        icon: '❓'
    };

    return (
        <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${config.bg} ${config.text} ${config.border} ${className}`}
        >
            {showIcon && <span>{config.icon}</span>}
            <span>{status || 'Unknown'}</span>
        </span>
    );
};

export default StatusBadge;
