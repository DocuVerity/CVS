import React, { useState } from 'react';
import { Upload, X, FileSpreadsheet } from 'lucide-react';
import { importSalesRecords } from '../../services/api';
import toast from 'react-hot-toast';

const FinalReviewImportModal = ({ onSuccess, onClose, importFunction = importSalesRecords }) => {
    const [file, setFile] = useState(null);
    const [loading, setLoading] = useState(false);

    const handleFileChange = (e) => {
        const selectedFile = e.target.files[0];
        if (selectedFile && (selectedFile.name.endsWith('.xlsx') || selectedFile.name.endsWith('.xls'))) {
            setFile(selectedFile);
        } else {
            toast.error('Please upload a valid Excel file (.xlsx or .xls)');
        }
    };

    const handleUpload = async () => {
        if (!file) return;

        setLoading(true);
        const formData = new FormData();
        formData.append('file', file);

        try {
            await importFunction(formData);
            toast.success('File imported successfully!');
            onSuccess();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Import failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl p-8 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors cursor-pointer relative"
                onClick={() => document.getElementById('fileInput').click()}>
                <input
                    type="file"
                    id="fileInput"
                    className="hidden"
                    accept=".xlsx, .xls"
                    onChange={handleFileChange}
                />

                {file ? (
                    <div className="flex flex-col items-center gap-2">
                        <FileSpreadsheet className="text-green-600 w-12 h-12" />
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{file.name}</span>
                        <button
                            onClick={(e) => { e.stopPropagation(); setFile(null); }}
                            className="mt-2 text-xs text-red-500 hover:text-red-600 font-medium"
                        >
                            Remove file
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-col items-center gap-2 text-center">
                        <Upload className="text-gray-400 w-12 h-12" />
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Click to upload Excel file</span>
                        <span className="text-xs text-gray-500">Supports .xlsx and .xls</span>
                    </div>
                )}
            </div>

            <div className="flex justify-end gap-3">
                <button
                    onClick={onClose}
                    className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                    Cancel
                </button>
                <button
                    onClick={handleUpload}
                    disabled={!file || loading}
                    className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                    {loading ? 'Importing...' : 'Start Import'}
                </button>
            </div>
        </div>
    );
};

export default FinalReviewImportModal;
