const ExcelJS = require('exceljs');
const { SalesRecord } = require('../models');
const { updateRecordStatus, calculateSubmissionDeadline } = require('../services/statusAutomation.service');
const { markRetailMasterUploaded } = require('../middleware/uploadGate.middleware');

const parseDate = (value) => {
    if (!value) return undefined;
    if (value instanceof Date) return value;

    if (typeof value === 'number') {
        return new Date(Math.round((value - 25569) * 86400 * 1000));
    }

    if (typeof value === 'string') {
        const parts = value.split(/[-\/]/);
        if (parts.length === 3) {
            const d = parseInt(parts[0]);
            const m = parseInt(parts[1]) - 1; // Month is 0-indexed
            const y = parseInt(parts[2]);
            if (d <= 31 && m <= 11 && y > 1900) {
                return new Date(y, m, d);
            }
        }
        const fallbackDate = new Date(value);
        return isNaN(fallbackDate.getTime()) ? undefined : fallbackDate;
    }
    return undefined;
};

const getSalesRecords = async (req, res) => {
    try {
        let { search, page, limit, sort } = req.query;
        page = parseInt(page) || 1;
        limit = parseInt(limit) || 10;
        const skip = (page - 1) * limit;

        // req.brandFilter is injected by tenantScope middleware:
        //   - dealers get { dealerCode } so they only see their own records
        //   - auditors / admins get {} (full visibility within this deployment)
        let query = { ...req.brandFilter };

        if (search) {
            query.$and = [
                { ...req.brandFilter },
                {
                    $or: [
                        { chasisNumber: { $regex: search, $options: 'i' } },
                        { dealerName: { $regex: search, $options: 'i' } },
                        { customerName: { $regex: search, $options: 'i' } },
                        { dealerCode: { $regex: search, $options: 'i' } }
                    ]
                }
            ];
            // Clear top-level fields since they're now in $and
            delete query.dealerCode;
        }


        const reservedKeys = ['page', 'limit', 'sort', 'search', 'format', 'status'];
        const schemaPaths = SalesRecord.schema.paths;

        Object.keys(req.query).forEach(key => {
            if (!reservedKeys.includes(key) && req.query[key]) {
                const value = req.query[key];
                const pathType = schemaPaths[key] ? schemaPaths[key].instance : null;

                if (pathType === 'Number') {
                    const numVal = Number(value);
                    if (!isNaN(numVal)) query[key] = numVal;
                } else if (pathType === 'Date') {
                    const dateVal = new Date(value);
                    if (!isNaN(dateVal.getTime())) query[key] = dateVal;
                } else {
                    query[key] = { $regex: value, $options: 'i' };
                }
            }
        });

        if (req.query.status) {
            const statuses = req.query.status.split(',').map(s => s.trim());
            query.status = statuses.length > 1 ? { $in: statuses } : statuses[0];
        }

        const total = await SalesRecord.countDocuments(query);
        const records = await SalesRecord.find(query)
            .sort(sort ? { [sort.split(':')[0]]: sort.split(':')[1] === 'desc' ? -1 : 1 } : { createdAt: -1 })
            .skip(skip)
            .limit(limit);

        res.json({
            success: true,
            data: records,
            pagination: { total, page, totalPages: Math.ceil(total / limit) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const createSalesRecord = async (req, res) => {
    try {
        const recordData = { ...req.body };

        // Enforce dealer scope from JWT — cannot be overridden by request body
        if (req.brandFilter.dealerCode) recordData.dealerCode = req.brandFilter.dealerCode;

        if (!recordData.submissionDeadline) {
            recordData.submissionDeadline = calculateSubmissionDeadline(recordData.addedTime);
        }

        if (!recordData.statusHistory) {
            recordData.statusHistory = [{
                status: recordData.status || 'Pending for Submission',
                changedAt: new Date(),
                changedBy: req.user?.email || 'system',
                reason: 'Record created'
            }];
        }

        const record = await SalesRecord.create(recordData);
        res.status(201).json({ success: true, data: record });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

const updateSalesRecord = async (req, res) => {
    try {
        const updateData = { ...req.body };
        const existingRecord = await SalesRecord.findById(req.params.id);

        if (!existingRecord) {
            return res.status(404).json({ success: false, message: 'Record not found' });
        }

        // Check if document uploads trigger status changes
        let statusAction = null;

        if (updateData.uploadData1stLot && !existingRecord.uploadData1stLot) {
            statusAction = 'upload1stLot';
        } else if (updateData.uploadDataFinalLot && !existingRecord.uploadDataFinalLot) {
            statusAction = 'uploadFinalLot';
        } else if (updateData.action === 'hold1stLot') {
            statusAction = 'hold1stLot';
            delete updateData.action; // Remove action from update data
        } else if (updateData.action === 'approve') {
            statusAction = 'approve';
            delete updateData.action; // Remove action from update data
        }

        // If status action detected, use status automation service
        if (statusAction) {
            const result = await updateRecordStatus(req.params.id, statusAction, {
                ...updateData,
                userId: req.user?.email || 'user'
            });
            res.json({ success: true, data: result.record });
        } else {
            // Regular update without status change
            const record = await SalesRecord.findByIdAndUpdate(
                req.params.id,
                updateData,
                { new: true, runValidators: true }
            );
            res.json({ success: true, data: record });
        }
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

const deleteSalesRecord = async (req, res) => {
    try {
        const record = await SalesRecord.findByIdAndDelete(req.params.id);
        if (!record) return res.status(404).json({ success: false, message: 'Record not found' });
        res.json({ success: true, message: 'Record deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const bulkDeleteSales = async (req, res) => {
    try {
        const { ids } = req.body;
        // Scope deletion to tenant filter (dealers can only delete their own records)
        await SalesRecord.deleteMany({ _id: { $in: ids }, ...req.brandFilter });
        res.json({ success: true, message: `Deleted ${ids.length} records` });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const importSalesRecords = async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    try {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(req.file.buffer);
        const sheet = workbook.worksheets[0];

        const headers = [];
        const firstRow = sheet.getRow(1);
        firstRow.eachCell((cell, colNum) => {
            headers[colNum] = (cell.value || '').toString().trim().toLowerCase();
        });

        const rawData = [];
        sheet.eachRow((row, rowNum) => {
            if (rowNum === 1) return;
            const obj = {};
            row.eachCell((cell, colNum) => {
                if (headers[colNum]) {
                    obj[headers[colNum]] = cell.value;
                }
            });
            rawData.push(obj);
        });
        const normalizedData = rawData;

        let successCount = 0;
        let failedCount = 0;
        let errors = [];
        let results = [];

        for (const [index, row] of normalizedData.entries()) {
            const rowNum = index + 2;

            const getVal = (keys) => {
                if (!Array.isArray(keys)) keys = [keys];
                for (const k of keys) {
                    const val = row[k.toLowerCase()];
                    if (val !== undefined) return val;
                }
                return undefined;
            };

            const addedTime = parseDate(getVal(['Added Time', 'AddedTime'])) || new Date();

            const data = {
                status: getVal('Status') || 'Pending for Submission',
                addedTime: addedTime,
                submissionDeadline: calculateSubmissionDeadline(addedTime),
                chasisNumber: getVal(['Chasis Number', 'Chasis No', 'Chassis Number']) || '',
                customerName: getVal('Customer Name'),
                dealerCode: getVal(['Dealer Code', 'DealerCode']) ? String(getVal(['Dealer Code', 'DealerCode'])) : '',
                dealerName: getVal('Dealer Name'),
                dealerCompanyName: getVal(['Dealer Company Name', 'Dealer Company']),
                outlet: getVal('Outlet'),
                model: getVal('Model'),

                uploadData1stLot: getVal(['Upload Data', 'Upload Document - 1st Lot', 'Upload Document']),
                uploadDataFinalLot: getVal(['Upload Document - Final Lot', 'Upload Document Final']),

                variantDescription: getVal(['Variant Description', 'Variant']),
                manufacturerDate: parseDate(getVal(['Manufacturer Date', 'Manuf Date'])),

                my: String(getVal('MY') || ''),
                vy: String(getVal('VY') || ''),
                vehicleStatus: getVal('Vehicle Status'),
                zone: getVal('Zone'),

                deliveryToCustomer: parseDate(getVal(['Delivery to Customer', 'Delivery Date'])),
                deliveryMonth: parseInt(getVal('Delivery Month')) || 0,
                deliveryYear: parseInt(getVal(['Delivery Year', 'Delivery year'])) || 0,
                orderDate: parseDate(getVal('Order Date')),
                asm: getVal('ASM'),

                retailClaim: getVal(['Retail Cl ...', 'Retail Claim', 'Retail Claim Status']),
                retailRule: getVal(['Retail Rule Amount', 'Retail Rule', 'Retail Rule Applied']),
                retailClaimStatus: getVal(['Retail Claim Status']),
                retailRuleRemarks1st: getVal(['Retail Rule Remarks (1st)', 'Retail Rule Remarks (1st Lot)']),
                retailRuleRemarksFinal: getVal(['Retail Rule Remarks (Final)', 'Retail Rule Remarks (Final Lot)']),

                loyaltyClaim: getVal('Loyalty Claim'),
                loyaltyAmount: parseFloat(getVal('Loyalty Amount')) || 0,
                loyaltyClaimStatus: getVal('Loyalty Claim Status'),
                loyaltyClaimRemarks1st: getVal('Loyalty Claim Remarks (1st Lot)'),
                loyaltyClaimRemarksFinal: getVal(['Loyalty Claim Remarks (Final)', 'Loyalty Claim Remarks (Final Lot)']),

                corporateClaim: getVal('Corporate Claim'),
                corporateType: getVal('Corporate Type'),
                corporateRegisteredName: getVal('Corporate Registered Name'),
                corporateAmount: parseFloat(getVal(['Corporate Amou ...', 'Corporate Amount'])) || 0,
                corporateClaimStatus: getVal('Corporate Claim Status'),
                corporateClaimRemarks1st: getVal(['Corporate Claim Remarks (1st)', 'Corporate Claim Remarks (1st Lot)']),
                corporateClaimRemarksFinal: getVal(['Corporate Claim Remarks (Final Lot)', 'Corporate Claim Remarks (Final L ...)']),

                exchangeClaim: getVal('Exchange Claim'),
                exchangeAmount: parseFloat(getVal(['Exchange Amount', 'Exchange Amount - Exchange Claim Status'])) || 0,
                exchangeClaimStatus: getVal('Exchange Claim Status'),
                exchangeClaimRemarks1st: getVal('Exchange Claim Remarks (1st Lot)'),
                exchangeClaimRemarksFinal: getVal('Exchange Claim Remarks (Final Lot)'),

                othersClaim: getVal(['Others Cla ...', 'Others Claim']),
                otherClaimType: getVal(['Other Claim Ty ...', 'Other Claim Type']),
                otherClaimAmount: parseFloat(getVal(['Other Claim Am ...', 'Other Claim Amount'])) || 0,
                otherClaimStatus: getVal(['Other Claim Stat ...', 'Other Claim Status']),
                otherClaimRemarks1st: getVal('Other Claim Remarks (1st Lot)'),
                otherClaimRemarksFinal: getVal(['Other Claim Remarks (Final L ...)', 'Other Claim Remarks (Final Lot)']),

                dealerRemarks1st: getVal('Dealer Remarks (1st Lot)'),
                dealerRemarksFinal: getVal(['Dealer Remarks (Final Lot)', 'Dealer Remarks (Final L ...)']),
                email: getVal('Email'),
                customId: parseInt(getVal('ID')) || 0
            };

            if (!data.chasisNumber || !data.dealerCode) {
                failedCount++;
                errors.push({ row: rowNum, error: 'Missing Chasis/Dealer Code' });
                continue;
            }

            try {
                const record = await SalesRecord.findOneAndUpdate(
                    { chasisNumber: data.chasisNumber },
                    data,
                    { upsert: true, new: true }
                );
                successCount++;
                results.push({
                    chasisNumber: data.chasisNumber,
                    recordId: record._id,
                    status: record.wasNew ? 'created' : 'updated'
                });
            } catch (upsertError) {
                failedCount++;
                errors.push({ row: rowNum, error: upsertError.message });
            }
        }

        // The retail (sales) file landing in the system is the gate that opens
        // dealer document uploads. Flip the flag once at least one row imported.
        if (successCount > 0) {
            try { await markRetailMasterUploaded(); } catch (e) {
                console.error('markRetailMasterUploaded failed:', e.message);
            }
        }

        res.json({
            success: true,
            summary: {
                total: rawData.length,
                inserted: successCount,
                failed: failedCount,
                errors
            },
            results: results
        });

    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const exportSalesRecords = async (req, res) => {
    try {
        const { format, ...filters } = req.query;
        // Start with tenant filter (dealers can only export their own records)
        let query = { ...req.brandFilter };

        const reservedKeys = ['page', 'limit', 'sort', 'search', 'format'];

        if (filters.search) {
            query.$and = [
                { ...req.brandFilter },
                {
                    $or: [
                        { chasisNumber: { $regex: filters.search, $options: 'i' } },
                        { dealerName: { $regex: filters.search, $options: 'i' } },
                        { dealerCode: { $regex: filters.search, $options: 'i' } }
                    ]
                }
            ];
            delete query.dealerCode;
        }

        Object.keys(filters).forEach(key => {
            if (!reservedKeys.includes(key) && filters[key]) {
                query[key] = { $regex: filters[key], $options: 'i' };
            }
        });

        if (req.query.ids) {
            const ids = req.query.ids.split(',');
            if (ids.length > 0) {
                query._id = { $in: ids };
            }
        }

        const records = await SalesRecord.find(query).lean();

        if (format === 'pdf') {
            const PDFDocument = require('pdfkit');
            const doc = new PDFDocument({ margin: 20, size: 'A4', layout: 'landscape' });
            res.setHeader('Content-Disposition', 'attachment; filename="sales_export.pdf"');
            res.setHeader('Content-Type', 'application/pdf');
            doc.pipe(res);

            doc.fontSize(16).font('Helvetica-Bold').text('Sales Data Export', { align: 'center' });
            doc.fontSize(9).font('Helvetica').text(`Generated: ${new Date().toLocaleString()} | Total: ${records.length} records`, { align: 'center' });
            doc.moveDown();

            const formatDate = (date) => date ? new Date(date).toLocaleDateString() : '-';
            const fv = (val) => val !== undefined && val !== null && val !== '' ? String(val).substring(0, 25) : '-';

            const drawTableRow = (y, cells, bgColor = null) => {
                let x = 20;
                doc.fontSize(6.5);
                cells.forEach((cell, i) => {
                    if (bgColor) {
                        doc.rect(x, y, cell.w, 12).fillAndStroke(bgColor, '#94a3b8');
                        doc.fillColor(cell.headerColor || 'black');
                    } else {
                        doc.rect(x, y, cell.w, 12).stroke('#d1d5db');
                    }
                    doc.font(cell.bold ? 'Helvetica-Bold' : 'Helvetica');
                    doc.text(cell.t || '-', x + 2, y + 2.5, { width: cell.w - 4, height: 10, lineBreak: false });
                    x += cell.w;
                });
                doc.fillColor('black');
                return y + 12;
            };

            records.forEach((r, idx) => {
                if (doc.y > 380) doc.addPage();

                doc.rect(20, doc.y, 802, 14).fill('#1e3a5f');
                doc.fillColor('white').fontSize(8).font('Helvetica-Bold');
                doc.text(`#${idx + 1} | Chasis: ${fv(r.chasisNumber)} | Dealer: ${fv(r.dealerName)} (${fv(r.dealerCode)}) | Status: ${fv(r.status)}`, 25, doc.y + 3);
                doc.fillColor('black').y += 17;

                let y = doc.y;

                y = drawTableRow(y, [
                    { t: 'Customer', w: 55, bold: true }, { t: fv(r.customerName), w: 85 },
                    { t: 'Company', w: 55, bold: true }, { t: fv(r.dealerCompanyName), w: 85 },
                    { t: 'Outlet', w: 40, bold: true }, { t: fv(r.outlet), w: 70 },
                    { t: 'Model', w: 40, bold: true }, { t: fv(r.model), w: 70 },
                    { t: 'Zone', w: 35, bold: true }, { t: fv(r.zone), w: 55 },
                    { t: 'ASM', w: 30, bold: true }, { t: fv(r.asm), w: 82 }
                ], '#e2e8f0');

                y = drawTableRow(y, [
                    { t: 'Variant', w: 45, bold: true }, { t: fv(r.variantDescription), w: 95 },
                    { t: 'Mfr Date', w: 50, bold: true }, { t: formatDate(r.manufacturerDate), w: 60 },
                    { t: 'MY', w: 25, bold: true }, { t: fv(r.my), w: 40 },
                    { t: 'VY', w: 25, bold: true }, { t: fv(r.vy), w: 40 },
                    { t: 'Veh Stat', w: 45, bold: true }, { t: fv(r.vehicleStatus), w: 60 },
                    { t: 'Order', w: 40, bold: true }, { t: formatDate(r.orderDate), w: 60 },
                    { t: 'Upload', w: 40, bold: true }, { t: fv(r.uploadData), w: 137 }
                ], '#e2e8f0');

                y = drawTableRow(y, [
                    { t: 'Delivery', w: 50, bold: true }, { t: formatDate(r.deliveryToCustomer), w: 65 },
                    { t: 'Del Month', w: 55, bold: true }, { t: fv(r.deliveryMonth), w: 40 },
                    { t: 'Del Year', w: 50, bold: true }, { t: fv(r.deliveryYear), w: 45 },
                    { t: '', w: 497 }
                ], '#e2e8f0');

                y += 2;
                doc.rect(20, y, 802, 10).fill('#3b82f6');
                doc.fillColor('white').fontSize(7).font('Helvetica-Bold').text('RETAIL CLAIMS', 25, y + 2);
                doc.fillColor('black');
                y += 11;
                y = drawTableRow(y, [
                    { t: 'Claim', w: 40, bold: true }, { t: fv(r.retailClaim), w: 75 },
                    { t: 'Rule', w: 45, bold: true }, { t: fv(r.retailRule), w: 75 },
                    { t: 'Status', w: 40, bold: true }, { t: fv(r.retailClaimStatus), w: 75 },
                    { t: 'Remarks 1st', w: 60, bold: true }, { t: fv(r.retailRuleRemarks1st), w: 190 },
                    { t: 'Remarks Final', w: 70, bold: true }, { t: fv(r.retailRuleRemarksFinal), w: 132 }
                ]);

                doc.rect(20, y, 802, 10).fill('#22c55e');
                doc.fillColor('white').fontSize(7).font('Helvetica-Bold').text('LOYALTY CLAIMS', 25, y + 2);
                doc.fillColor('black');
                y += 11;
                y = drawTableRow(y, [
                    { t: 'Claim', w: 40, bold: true }, { t: fv(r.loyaltyClaim), w: 75 },
                    { t: 'Amount', w: 45, bold: true }, { t: fv(r.loyaltyAmount), w: 75 },
                    { t: 'Status', w: 40, bold: true }, { t: fv(r.loyaltyClaimStatus), w: 75 },
                    { t: 'Remarks 1st', w: 60, bold: true }, { t: fv(r.loyaltyClaimRemarks1st), w: 190 },
                    { t: 'Remarks Final', w: 70, bold: true }, { t: fv(r.loyaltyClaimRemarksFinal), w: 132 }
                ]);

                doc.rect(20, y, 802, 10).fill('#a855f7');
                doc.fillColor('white').fontSize(7).font('Helvetica-Bold').text('CORPORATE CLAIMS', 25, y + 2);
                doc.fillColor('black');
                y += 11;
                y = drawTableRow(y, [
                    { t: 'Claim', w: 40, bold: true }, { t: fv(r.corporateClaim), w: 55 },
                    { t: 'Type', w: 35, bold: true }, { t: fv(r.corporateType), w: 75 },
                    { t: 'Name', w: 35, bold: true }, { t: fv(r.corporateRegisteredName), w: 100 },
                    { t: 'Amount', w: 45, bold: true }, { t: fv(r.corporateAmount), w: 55 },
                    { t: 'Status', w: 40, bold: true }, { t: fv(r.corporateClaimStatus), w: 65 },
                    { t: 'Rmks 1st', w: 50, bold: true }, { t: fv(r.corporateClaimRemarks1st), w: 105 },
                    { t: 'Rmks Final', w: 50, bold: true }, { t: fv(r.corporateClaimRemarksFinal), w: 52 }
                ]);

                doc.rect(20, y, 802, 10).fill('#ef4444');
                doc.fillColor('white').fontSize(7).font('Helvetica-Bold').text('EXCHANGE CLAIMS', 25, y + 2);
                doc.fillColor('black');
                y += 11;
                y = drawTableRow(y, [
                    { t: 'Claim', w: 40, bold: true }, { t: fv(r.exchangeClaim), w: 75 },
                    { t: 'Amount', w: 45, bold: true }, { t: fv(r.exchangeAmount), w: 75 },
                    { t: 'Status', w: 40, bold: true }, { t: fv(r.exchangeClaimStatus), w: 75 },
                    { t: 'Remarks 1st', w: 60, bold: true }, { t: fv(r.exchangeClaimRemarks1st), w: 190 },
                    { t: 'Remarks Final', w: 70, bold: true }, { t: fv(r.exchangeClaimRemarksFinal), w: 132 }
                ]);

                doc.rect(20, y, 802, 10).fill('#eab308');
                doc.fillColor('white').fontSize(7).font('Helvetica-Bold').text('OTHER CLAIMS', 25, y + 2);
                doc.fillColor('black');
                y += 11;
                y = drawTableRow(y, [
                    { t: 'Claim', w: 40, bold: true }, { t: fv(r.othersClaim), w: 65 },
                    { t: 'Type', w: 35, bold: true }, { t: fv(r.otherClaimType), w: 75 },
                    { t: 'Amount', w: 45, bold: true }, { t: fv(r.otherClaimAmount), w: 60 },
                    { t: 'Status', w: 40, bold: true }, { t: fv(r.otherClaimStatus), w: 70 },
                    { t: 'Rmks 1st', w: 50, bold: true }, { t: fv(r.otherClaimRemarks1st), w: 160 },
                    { t: 'Rmks Final', w: 55, bold: true }, { t: fv(r.otherClaimRemarksFinal), w: 107 }
                ]);

                doc.rect(20, y, 802, 10).fill('#6b7280');
                doc.fillColor('white').fontSize(7).font('Helvetica-Bold').text('DEALER REMARKS', 25, y + 2);
                doc.fillColor('black');
                y += 11;
                y = drawTableRow(y, [
                    { t: '1st Remark', w: 65, bold: true }, { t: fv(r.dealerRemarks1st), w: 335 },
                    { t: 'Final Remark', w: 70, bold: true }, { t: fv(r.dealerRemarksFinal), w: 332 }
                ]);

                doc.y = y + 10;
            });

            doc.end();
        } else {
            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Sales Data');

            if (records.length > 0) {
                const firstRecord = records[0];
                const keys = Object.keys(firstRecord);
                worksheet.columns = keys.map(k => ({
                    header: k,
                    key: k,
                    width: 20
                }));
                records.forEach(record => worksheet.addRow(record));
            }

            const buffer = await workbook.xlsx.writeBuffer();

            res.setHeader('Content-Disposition', 'attachment; filename="sales_export.xlsx"');
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.send(buffer);
        }

    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = {
    getSalesRecords,
    createSalesRecord,
    updateSalesRecord,
    deleteSalesRecord,
    bulkDeleteSales,
    importSalesRecords,
    exportSalesRecords
};
