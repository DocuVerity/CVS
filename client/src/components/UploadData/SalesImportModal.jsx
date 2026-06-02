import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { importSalesRecords } from '../../services/api';
import { Upload, FileSpreadsheet } from 'lucide-react';
import toast from 'react-hot-toast';

const SalesImportModal = ({ onSuccess, onClose, brand, importFunction = importSalesRecords }) => {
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
        if (brand) formData.append('brand', brand); // Send brand context

        try {
            const { data } = await importFunction(formData);
            setResult(data.summary);
            if (data.summary.failed === 0) {
                toast.success(`Successfully processed ${data.summary.total} rows`);
            } else {
                toast.error(`Import completed with ${data.summary.failed} errors`);
            }
            if (data.summary.failed === 0 && onSuccess) onSuccess();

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
                    <div className="p-4 bg-red-50 rounded-lg">
                        <div className="text-2xl font-bold text-red-600">{result.failed}</div>
                        <div className="text-xs text-red-800 uppercase font-bold tracking-wider">Failed</div>
                    </div>
                </div>
                {result.failed > 0 && result.errors && (
                    <div className="max-h-60 overflow-y-auto border rounded text-xs">
                        <table className="w-full text-left">
                            <thead><tr className="bg-gray-100"><th className="p-2">Row</th><th className="p-2">Error</th></tr></thead>
                            <tbody>
                                {result.errors.map((e, i) => (
                                    <tr key={i} className="border-t text-red-600">
                                        <td className="p-2">{e.row}</td>
                                        <td className="p-2">{e.error}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                <div className="flex justify-end pt-4">
                    <button onClick={() => { if (onSuccess) onSuccess(); onClose(); }} className="px-6 py-2 bg-gray-900 text-white rounded">Close</button>
                </div>
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors
                    ${isDragActive ? 'border-pink-500 bg-pink-50' : 'border-gray-300 hover:border-pink-400 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-800'}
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
                        </div>
                    ) : (
                        <div>
                            <p className="text-lg font-medium text-gray-900 dark:text-white">Click to upload</p>
                            <p className="text-sm text-gray-500">Excel (.xlsx)</p>
                        </div>
                    )}
                </div>
            </div>
            <div className="flex justify-end gap-3">
                <button onClick={onClose} className="px-4 py-2 border rounded">Cancel</button>
                <button onClick={handleUpload} disabled={!file || uploading} className="px-4 py-2 bg-pink-500 text-white rounded hover:bg-pink-600 disabled:opacity-50">
                    {uploading ? 'Uploading...' : 'Import'}
                </button>
            </div>
        </div>
    );
};

export default SalesImportModal;
