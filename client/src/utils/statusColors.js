export const statusColorMap = {
    'Pending for Submission': { bg: 'bg-yellow-100', text: 'text-yellow-800' },
    'Under 1st Lot Review': { bg: 'bg-blue-100', text: 'text-blue-800' },
    'Processed 1st Lot - Submission Pending': { bg: 'bg-pink-100', text: 'text-pink-800' },
    'Under Final Review': { bg: 'bg-indigo-100', text: 'text-indigo-800' },
    'Final Processing Done': { bg: 'bg-green-100', text: 'text-green-800' },
    'Time Barred': { bg: 'bg-red-100', text: 'text-red-800' },
};

export const getStatusColors = (status) => {
    return statusColorMap[status] || { bg: 'bg-gray-100', text: 'text-gray-800' };
};