import React, { useState } from 'react';
import axios from 'axios';

/**
 * ApprovalButtons Component
 * Reusable component for approving/rejecting first or second lot submissions
 * 
 * Props:
 * - recordId: MongoDB _id of the record
 * - recordStatus: Current status of the record
 * - lot: 'first' or 'second'
 * - onSuccess: Callback function after successful action
 */
const ApprovalButtons = ({ recordId, recordStatus, lot, onSuccess }) => {
    const [loading, setLoading] = useState(false);
    const [showRejectModal, setShowRejectModal] = useState(false);
    const [rejectionReason, setRejectionReason] = useState('');

    const getApiPath = () => '/api/sales-records';

    // Check if buttons should be shown based on status
    const shouldShowButtons = () => {
        if (lot === 'first') {
            return recordStatus === 'Under 1st Lot Review';
        } else if (lot === 'second') {
            return recordStatus === 'Under Second Lot Review';
        }
        return false;
    };

    const handleApprove = async () => {
        try {
            setLoading(true);
            const endpoint = lot === 'first' ? 'approve-first' : 'approve-second';
            const apiPath = getApiPath();

            const response = await axios.put(
                `${apiPath}/${recordId}/${endpoint}`,
                {},
                {
                    headers: {
                        Authorization: `Bearer ${localStorage.getItem('token')}`
                    }
                }
            );

            if (response.data.success) {
                alert(`✅ ${lot === 'first' ? 'First' : 'Second'} lot approved successfully!`);
                if (onSuccess) onSuccess(response.data.data);
            }
        } catch (error) {
            console.error('Approval error:', error);
            alert(`❌ Error: ${error.response?.data?.message || error.message}`);
        } finally {
            setLoading(false);
        }
    };

    const handleReject = async () => {
        if (!rejectionReason.trim()) {
            alert('Please provide a rejection reason');
            return;
        }

        try {
            setLoading(true);
            const endpoint = lot === 'first' ? 'reject-first' : 'reject-second';
            const apiPath = getApiPath();

            const response = await axios.put(
                `${apiPath}/${recordId}/${endpoint}`,
                { rejectionReason },
                {
                    headers: {
                        Authorization: `Bearer ${localStorage.getItem('token')}`
                    }
                }
            );

            if (response.data.success) {
                const record = response.data.data;
                if (lot === 'first') {
                    const deadline = new Date(record.secondLotDeadline).toLocaleDateString();
                    alert(`❌ First lot rejected. Dealer has until ${deadline} to resubmit.`);
                } else {
                    alert('❌ Second lot rejected. Final rejection.');
                }
                setShowRejectModal(false);
                setRejectionReason('');
                if (onSuccess) onSuccess(record);
            }
        } catch (error) {
            console.error('Rejection error:', error);
            alert(`❌ Error: ${error.response?.data?.message || error.message}`);
        } finally {
            setLoading(false);
        }
    };

    if (!shouldShowButtons()) {
        return null;
    }

    return (
        <div className="approval-buttons">
            <button
                onClick={handleApprove}
                disabled={loading}
                className="btn-approve"
                style={{
                    backgroundColor: '#51cf66',
                    color: 'white',
                    padding: '8px 16px',
                    border: 'none',
                    borderRadius: '4px',
                    marginRight: '8px',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    opacity: loading ? 0.6 : 1
                }}
            >
                {loading ? '⏳ Processing...' : '✅ Approve'}
            </button>

            <button
                onClick={() => setShowRejectModal(true)}
                disabled={loading}
                className="btn-reject"
                style={{
                    backgroundColor: '#ff6b6b',
                    color: 'white',
                    padding: '8px 16px',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    opacity: loading ? 0.6 : 1
                }}
            >
                {loading ? '⏳ Processing...' : '❌ Reject'}
            </button>

            {/* Rejection Modal */}
            {showRejectModal && (
                <div
                    className="modal-overlay"
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        backgroundColor: 'rgba(0, 0, 0, 0.5)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 1000
                    }}
                    onClick={() => setShowRejectModal(false)}
                >
                    <div
                        className="modal-content"
                        style={{
                            backgroundColor: 'white',
                            padding: '24px',
                            borderRadius: '8px',
                            maxWidth: '500px',
                            width: '90%',
                            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)'
                        }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 style={{ marginTop: 0 }}>
                            {lot === 'first' ? 'Reject First Lot' : 'Reject Second Lot (Final)'}
                        </h3>

                        {lot === 'first' && (
                            <p style={{ color: '#666', fontSize: '14px' }}>
                                ℹ️ Rejecting will give the dealer 10 days to resubmit.
                            </p>
                        )}

                        {lot === 'second' && (
                            <p style={{ color: '#ff6b6b', fontSize: '14px', fontWeight: 'bold' }}>
                                ⚠️ This is a final rejection. No more submission chances.
                            </p>
                        )}

                        <textarea
                            value={rejectionReason}
                            onChange={(e) => setRejectionReason(e.target.value)}
                            placeholder="Enter rejection reason (required)"
                            rows={4}
                            style={{
                                width: '100%',
                                padding: '12px',
                                border: '1px solid #ddd',
                                borderRadius: '4px',
                                fontSize: '14px',
                                resize: 'vertical',
                                marginBottom: '16px'
                            }}
                        />

                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                            <button
                                onClick={() => {
                                    setShowRejectModal(false);
                                    setRejectionReason('');
                                }}
                                style={{
                                    padding: '8px 16px',
                                    border: '1px solid #ddd',
                                    borderRadius: '4px',
                                    backgroundColor: 'white',
                                    cursor: 'pointer'
                                }}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleReject}
                                disabled={loading || !rejectionReason.trim()}
                                style={{
                                    padding: '8px 16px',
                                    border: 'none',
                                    borderRadius: '4px',
                                    backgroundColor: '#ff6b6b',
                                    color: 'white',
                                    cursor: loading || !rejectionReason.trim() ? 'not-allowed' : 'pointer',
                                    opacity: loading || !rejectionReason.trim() ? 0.6 : 1
                                }}
                            >
                                {loading ? '⏳ Rejecting...' : 'Confirm Rejection'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ApprovalButtons;
