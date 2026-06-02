import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { importDealers } from '../../services/api';
import { Upload, FileSpreadsheet, AlertCircle, CheckCircle, X } from 'lucide-react';
import toast from 'react-hot-toast';

const ImportModal = ({ onSuccess, onClose }) => {
    const [file, setFile] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [result, setResult] = useState(null);

    const onDrop = useCallback(acceptedFiles => {
        setFile(acceptedFiles[0]);
        setResult(null);
    }, []);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        accept: {
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
            'text/csv': ['.csv']
        },
        maxFiles: 1
    });

    const handleUpload = async () => {
        if (!file) return;
        setUploading(true);
        const formData = new FormData();
        formData.append('file', file);

        try {
            const { data } = await importDealers(formData);
            setResult(data.summary);
            if (data.summary.failed === 0) {
                toast.success(`Successfully processed ${data.summary.total} rows`);
                onSuccess();
            } else {
                toast.error(`Import completed with ${data.summary.failed} errors`);
                onSuccess();
            }
        } catch (error) {
            toast.error('Import failed');
            console.error(error);
        } finally {
            setUploading(false);
        }
    };

    if (result) {
        return (
            <div className="space-y-4">
                <div className="grid grid-cols-3 gap-4 text-center">
                    <div className="p-4 bg-green-50 rounded-lg">
                        <div className="text-2xl font-bold text-green-600">{result.inserted}</div>
                        <div className="text-xs text-green-800 uppercase font-bold tracking-wider">Inserted</div>
                    </div>
                    <div className="p-4 bg-blue-50 rounded-lg">
                        <div className="text-2xl font-bold text-blue-600">{result.updated}</div>
                        <div className="text-xs text-blue-800 uppercase font-bold tracking-wider">Updated</div>
                    </div>
                    <div className="p-4 bg-red-50 rounded-lg">
                        <div className="text-2xl font-bold text-red-600">{result.failed}</div>
                        <div className="text-xs text-red-800 uppercase font-bold tracking-wider">Failed</div>
                    </div>
                </div>

                {result.failedRows?.length > 0 && (
                    <div className="mt-4">
                        <h4 className="font-bold text-gray-700 dark:text-gray-300 mb-2">Error Log</h4>
                        <div className="max-h-60 overflow-y-auto border rounded-lg text-sm">
                            <table className="w-full text-left">
                                <thead className="bg-gray-50 dark:bg-gray-800 text-gray-500">
                                    <tr>
                                        <th className="p-2">Row</th>
                                        <th className="p-2">Error</th>
                                        <th className="p-2">Data</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {result.failedRows.map((err, i) => (
                                        <tr key={i} className="text-red-600">
                                            <td className="p-2 font-mono">{err.row}</td>
                                            <td className="p-2">{err.error}</td>
                                            <td className="p-2 text-xs text-gray-500 truncate max-w-[200px]">{JSON.stringify(err.data)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                <div className="flex justify-end pt-4">
                    <button
                        onClick={onClose}
                        className="px-6 py-2.5 rounded-lg bg-gray-900 text-white hover:bg-gray-800"
                    >
                        Close
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors
                    ${isDragActive ? 'border-primary-500 bg-primary-50' : 'border-gray-300 hover:border-primary-400 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-800'}
                `}
            >
                <input {...getInputProps()} />
                <div className="flex flex-col items-center gap-3">
                    <div className="p-4 bg-gray-100 dark:bg-gray-700 rounded-full">
                        {file ? <FileSpreadsheet className="text-green-600" size={32} /> : <Upload className="text-gray-400" size={32} />}
                    </div>
                    {file ? (
                        <div>
                            <p className="text-lg font-medium text-gray-900 dark:text-white">{file.name}</p>
                            <p className="text-sm text-gray-500">{(file.size / 1024).toFixed(2)} KB</p>
                        </div>
                    ) : (
                        <div>
                            <p className="text-lg font-medium text-gray-900 dark:text-white">Click to upload or drag and drop</p>
                            <p className="text-sm text-gray-500">Excel (.xlsx) or CSV files</p>
                        </div>
                    )}
                </div>
            </div>

            <div className="flex justify-end gap-3">
                <button
                    onClick={onClose}
                    className="px-6 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                    Cancel
                </button>
                <button
                    onClick={handleUpload}
                    disabled={!file || uploading}
                    className="px-6 py-2.5 rounded-lg bg-primary-600 text-white font-medium hover:bg-primary-700 transition-colors shadow-lg shadow-primary-500/30 disabled:opacity-70 disabled:cursor-not-allowed flex items-center gap-2"
                >
                    {uploading && <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />}
                    {uploading ? 'Processing...' : 'Start Import'}
                </button>
            </div>
        </div>
    );
};

export default ImportModal;
