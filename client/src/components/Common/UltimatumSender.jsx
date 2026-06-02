import React, { useState } from 'react';
import axios from 'axios';

/**
 * UltimatumSender Component
 * Send ultimatum notifications to dealers about pending submissions.
 *
 * Props:
 * - section: 'sales', 'claims', or 'rto'
 * - onSuccess: Callback after successful ultimatum sending
 */
const UltimatumSender = ({ section, onSuccess }) => {
    const [dealerCode, setDealerCode] = useState('');
    const [deadlineDays, setDeadlineDays] = useState(15);
    const [loading, setLoading] = useState(false);
    const [isBulk, setIsBulk] = useState(false);
    const [dealerCodes, setDealerCodes] = useState('');

    const handleSendUltimatum = async () => {
        try {
            setLoading(true);

            if (isBulk) {
                // Bulk send
                const codes = dealerCodes
                    .split(',')
                    .map(code => code.trim())
                    .filter(code => code.length > 0);

                if (codes.length === 0) {
                    alert('Please enter at least one dealer code');
                    return;
                }

                const response = await axios.post(
                    '/api/ultimatum/bulk',
                    {
                        dealerCodes: codes,
                        brand,
                        section,
                        deadlineDays: parseInt(deadlineDays)
                    },
                    {
                        headers: {
                            Authorization: `Bearer ${localStorage.getItem('token')}`
                        }
                    }
                );

                if (response.data.success) {
                    alert(`✅ Ultimatum sent to ${response.data.successfulDealers} dealers!\n${response.data.totalRecordsUpdated} records updated.`);
                    setDealerCodes('');
                    if (onSuccess) onSuccess(response.data);
                }
            } else {
                // Single send
                if (!dealerCode.trim()) {
                    alert('Please enter a dealer code');
                    return;
                }

                const response = await axios.post(
                    '/api/ultimatum/send',
                    {
                        dealerCode: dealerCode.trim(),
                        brand,
                        section,
                        deadlineDays: parseInt(deadlineDays)
                    },
                    {
                        headers: {
                            Authorization: `Bearer ${localStorage.getItem('token')}`
                        }
                    }
                );

                if (response.data.success) {
                    const deadline = new Date(response.data.deadline).toLocaleDateString();
                    alert(`✅ Ultimatum sent to ${response.data.dealerCode}!\n${response.data.recordsUpdated} records updated.\nDeadline: ${deadline}`);
                    setDealerCode('');
                    if (onSuccess) onSuccess(response.data);
                }
            }
        } catch (error) {
            console.error('Ultimatum error:', error);
            alert(`❌ Error: ${error.response?.data?.message || error.message}`);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="ultimatum-sender" style={{
            backgroundColor: '#f8f9fa',
            padding: '20px',
            borderRadius: '8px',
            border: '1px solid #dee2e6',
            marginBottom: '20px'
        }}>
            <h3 style={{ marginTop: 0, marginBottom: '16px' }}>
                📨 Send Ultimatum - {brand} {section.toUpperCase()}
            </h3>

            {/* Mode Toggle */}
            <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input
                        type="checkbox"
                        checked={isBulk}
                        onChange={(e) => setIsBulk(e.target.checked)}
                    />
                    <span>Bulk Send (Multiple Dealers)</span>
                </label>
            </div>

            {/* Single Dealer Input */}
            {!isBulk && (
                <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', marginBottom: '4px', fontWeight: '500' }}>
                        Dealer Code
                    </label>
                    <input
                        type="text"
                        value={dealerCode}
                        onChange={(e) => setDealerCode(e.target.value)}
                        placeholder="e.g., DEALER001"
                        style={{
                            width: '100%',
                            padding: '8px 12px',
                            border: '1px solid #ddd',
                            borderRadius: '4px',
                            fontSize: '14px'
                        }}
                    />
                </div>
            )}

            {/* Bulk Dealer Input */}
            {isBulk && (
                <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', marginBottom: '4px', fontWeight: '500' }}>
                        Dealer Codes (comma-separated)
                    </label>
                    <textarea
                        value={dealerCodes}
                        onChange={(e) => setDealerCodes(e.target.value)}
                        placeholder="e.g., DEALER001, DEALER002, DEALER003"
                        rows={3}
                        style={{
                            width: '100%',
                            padding: '8px 12px',
                            border: '1px solid #ddd',
                            borderRadius: '4px',
                            fontSize: '14px',
                            resize: 'vertical'
                        }}
                    />
                </div>
            )}

            {/* Deadline Days */}
            <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', marginBottom: '4px', fontWeight: '500' }}>
                    Deadline (Days)
                </label>
                <input
                    type="number"
                    value={deadlineDays}
                    onChange={(e) => setDeadlineDays(e.target.value)}
                    min="1"
                    max="60"
                    style={{
                        width: '100px',
                        padding: '8px 12px',
                        border: '1px solid #ddd',
                        borderRadius: '4px',
                        fontSize: '14px'
                    }}
                />
                <span style={{ marginLeft: '8px', color: '#666', fontSize: '14px' }}>
                    (Default: 15 days for first lot)
                </span>
            </div>

            {/* Send Button */}
            <button
                onClick={handleSendUltimatum}
                disabled={loading || (!isBulk && !dealerCode.trim()) || (isBulk && !dealerCodes.trim())}
                style={{
                    backgroundColor: '#228be6',
                    color: 'white',
                    padding: '10px 20px',
                    border: 'none',
                    borderRadius: '4px',
                    fontSize: '16px',
                    cursor: loading || (!isBulk && !dealerCode.trim()) || (isBulk && !dealerCodes.trim()) ? 'not-allowed' : 'pointer',
                    opacity: loading || (!isBulk && !dealerCode.trim()) || (isBulk && !dealerCodes.trim()) ? 0.6 : 1
                }}
            >
                {loading ? '⏳ Sending...' : `📨 Send Ultimatum${isBulk ? ' (Bulk)' : ''}`}
            </button>

            {/* Info Box */}
            <div style={{
                marginTop: '16px',
                padding: '12px',
                backgroundColor: '#e7f5ff',
                border: '1px solid #74c0fc',
                borderRadius: '4px',
                fontSize: '13px',
                color: '#1864ab'
            }}>
                ℹ️ <strong>What happens:</strong> All pending records for the selected dealer(s) will have their
                submission deadline set to {deadlineDays} days from now. Dealers will be notified via Socket.IO.
            </div>
        </div>
    );
};

export default UltimatumSender;
