import React, { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, FileSpreadsheet, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { uploadDealerFirstLot, uploadFinalLotDocument } from '../../services/api';

const lotLabel = {
    first: '1st Lot Document',
    final: 'Final Lot Document'
};

const DealerDocumentUpload = ({ record, lot = 'first', onUploaded }) => {
    const [file, setFile] = useState(null);
    const [busy, setBusy] = useState(false);

    const existingUrl = lot === 'final' ? record.uploadDataFinalLot : record.uploadData1stLot;

    const onDrop = useCallback((accepted) => {
        if (accepted?.[0]) setFile(accepted[0]);
    }, []);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        accept: {
            'application/pdf': ['.pdf'],
            'image/png': ['.png'],
            'image/jpeg': ['.jpg', '.jpeg']
        },
        maxFiles: 1
    });

    const handleSubmit = async () => {
        if (!file) return;
        setBusy(true);
        const fd = new FormData();
        fd.append('file', file);
        try {
            const fn = lot === 'final' ? uploadFinalLotDocument : uploadDealerFirstLot;
            const { data } = await fn(record._id, fd);
            toast.success(`${lotLabel[lot]} uploaded`);
            setFile(null);
            if (onUploaded) onUploaded(data?.data);
        } catch (err) {
            const code = err?.response?.data?.code;
            const msg = err?.response?.data?.message || 'Upload failed';
            if (code === 'RETAIL_MASTER_MISSING') {
                toast.error('Auditor has not uploaded the retail file yet.');
            } else {
                toast.error(msg);
            }
        } finally {
            setBusy(false);
        }
    };

    if (existingUrl) {
        return (
            <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-md px-3 py-2">
                <CheckCircle2 size={16} />
                <span>{lotLabel[lot]} on file</span>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors text-sm
                    ${isDragActive ? 'border-[#378895] bg-[#378895]/5' : 'border-gray-300 hover:border-[#378895] hover:bg-gray-50'}`}
            >
                <input {...getInputProps()} />
                <div className="flex flex-col items-center gap-2">
                    {file
                        ? <FileSpreadsheet className="text-[#378895]" size={20} />
                        : <Upload className="text-gray-400" size={20} />}
                    {file
                        ? <span className="font-medium text-gray-800 break-all">{file.name}</span>
                        : <span className="text-gray-500">Drop {lotLabel[lot]} (PDF / PNG / JPG)</span>}
                </div>
            </div>
            <button
                onClick={handleSubmit}
                disabled={!file || busy}
                className="w-full px-3 py-1.5 text-sm bg-[#378895] text-white rounded-md hover:bg-[#2c6c77] disabled:opacity-50"
            >
                {busy ? 'Uploading…' : 'Upload'}
            </button>
        </div>
    );
};

export default DealerDocumentUpload;
