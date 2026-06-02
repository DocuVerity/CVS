const FinalRecord = require('../models/FinalRecord');
const XLSX = require('xlsx');

const fs = require('fs');
const path = require('path');

// @desc    Get all final records
// @route   GET /api/final-reviews
// @access  Private
exports.getFinalRecords = async (req, res) => {
    try {
        const { page = 1, limit = 10, search, status } = req.query;
        const query = {};

        if (search) {
            query.$or = [
                { chasisNumber: { $regex: search, $options: 'i' } },
                { customerName: { $regex: search, $options: 'i' } },
                { dealerCode: { $regex: search, $options: 'i' } },
                { dealerName: { $regex: search, $options: 'i' } }
            ];
        }

        if (status && status !== 'All Status') {
            query.status = status;
        }

        const count = await FinalRecord.countDocuments(query);
        const records = await FinalRecord.find(query)
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .sort({ createdAt: -1 });

        res.json({
            data: records,
            pagination: {
                total: count,
                totalPages: Math.ceil(count / limit),
                page: Number(page),
                limit: Number(limit)
            }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Create final record
// @route   POST /api/final-reviews
// @access  Private
exports.createFinalRecord = async (req, res) => {
    try {
        const record = await FinalRecord.create(req.body);
        res.status(201).json(record);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

// @desc    Update final record
// @route   PUT /api/final-reviews/:id
// @access  Private
exports.updateFinalRecord = async (req, res) => {
    try {
        const record = await FinalRecord.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!record) return res.status(404).json({ message: 'Record not found' });
        res.json(record);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

// @desc    Delete final record
// @route   DELETE /api/final-reviews/:id
// @access  Private
exports.deleteFinalRecord = async (req, res) => {
    try {
        const record = await FinalRecord.findByIdAndDelete(req.params.id);
        if (!record) return res.status(404).json({ message: 'Record not found' });
        res.json({ message: 'Record deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Bulk delete final records
// @route   POST /api/final-reviews/bulk-delete
// @access  Private
exports.bulkDeleteFinalRecords = async (req, res) => {
    try {
        const { ids } = req.body;
        await FinalRecord.deleteMany({ _id: { $in: ids } });
        res.json({ message: 'Records deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Import final records from Excel
// @route   POST /api/final-reviews/import
// @access  Private
exports.importFinalRecords = async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

        const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const data = XLSX.utils.sheet_to_json(sheet);

        const normalizeKey = (key) => key ? key.toString().trim().toLowerCase() : '';

        const records = data.map(rawRow => {
            // Create a normalized row object where keys are lowercase and trimmed
            const row = {};
            Object.keys(rawRow).forEach(key => {
                row[normalizeKey(key)] = rawRow[key];
            });

            return {
                status: row['status'] || 'Pending',
                uploadData1stLot: row['upload document - 1st lot'],
                uploadDataFinalLot: row['upload document final lot'],
                addedTime: row['added time'] ? new Date(row['added time']) : new Date(),
                chasisNumber: row['chasis number'],
                customerName: row['customer name'],
                dealerCode: row['dealer code'],
                dealerName: row['dealer name'],
                dealerCompanyName: row['dealer company name'],
                outlet: row['outlet'],
                model: row['model'],
                variantDescription: row['variant description'],
                manufacturerDate: row['manufacturer date'],
                my: row['my'],
                vy: row['vy'],
                vehicleStatus: row['vehicle status'],
                zone: row['zone'],
                deliveryToCustomer: row['delivery to customer'],
                deliveryMonth: row['delivery month'],
                deliveryYear: row['delivery year'],
                orderDate: row['order date'],
                asm: row['asm'],
                retailClaim: row['retail claim'],
                retailRule: row['retail rule amount'] || row['retail rule'],
                retailClaimStatus: row['retail claim status'],
                retailRuleRemarks1st: row['retail rule remarks (1st)'],
                retailRuleRemarksFinal: row['retail rule remarks (final lot)'] || row['retail rule remarks (final)'],
                loyaltyClaim: row['loyalty claim'],
                loyaltyAmount: row['loyalty amount'],
                loyaltyClaimStatus: row['loyalty claim status'],
                loyaltyClaimRemarks1st: row['loyalty claim remarks (1st lot)'],
                loyaltyClaimRemarksFinal: row['loyalty claim remarks (final)'],
                corporateClaim: row['corporate claim'],
                corporateType: row['corporate type'],
                corporateRegisteredName: row['corporate registered name'],
                corporateAmount: row['corporate amou ...'] || row['corporate amount'],
                corporateClaimStatus: row['corporate claim status'],
                corporateClaimRemarks1st: row['corporate claim remarks (1st)'],
                corporateClaimRemarksFinal: row['corporate claim remarks (final lot)'],
                exchangeClaim: row['exchange claim'],
                exchangeAmount: row['exchange amount'],
                exchangeClaimStatus: row['exchange claim status'],
                exchangeClaimRemarks1st: row['exchange claim remarks (1st lot)'],
                exchangeClaimRemarksFinal: row['exchange claim remarks (final lot)'],
                othersClaim: row['others cla ...'] || row['others claim'],
                otherClaimType: row['other claim ty ...'] || row['other claim type'],
                otherClaimAmount: row['other claim am ...'] || row['other claim amount'],
                otherClaimStatus: row['other claim stat ...'] || row['other claim status'],
                otherClaimRemarks1st: row['other claim remarks (1st lot)'],
                otherClaimRemarksFinal: row['other claim remarks (final l ... )'] || row['other claim remarks (final lot)'],
                dealerRemarks1st: row['dealer remarks (1st lot)'],
                dealerRemarksFinal: row['dealer remarks (final lot)'],
            };
        });

        await FinalRecord.insertMany(records);
        res.json({ message: 'Import successful', count: records.length });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Import failed: ' + error.message });
    }
};

// @desc    Export final records
// @route   GET /api/final-reviews/export
// @access  Private
exports.exportFinalRecords = async (req, res) => {
    try {
        const { format, ids } = req.query;
        let query = {};
        if (ids) {
            const idsArray = ids.split(',');
            if (idsArray.length > 0) {
                query._id = { $in: idsArray };
            }
        }
        const records = await FinalRecord.find(query).sort({ createdAt: -1 });

        const data = records.map(r => ({
            'Status': r.status,
            'Upload Document - 1st Lot': r.uploadData1stLot,
            'upload document final lot': r.uploadDataFinalLot,
            'added time': r.addedTime,
            'chasis number': r.chasisNumber,
            'customer name': r.customerName,
            'dealer code': r.dealerCode,
            'dealer name': r.dealerName,
            'dealer company name': r.dealerCompanyName,
            'outlet': r.outlet,
            'model': r.model,
            'variant description': r.variantDescription,
            'manufacturer date': r.manufacturerDate,
            'MY': r.my,
            'VY': r.vy,
            'Vehicle Status': r.vehicleStatus,
            'Zone': r.zone,
            'Delivery to Customer': r.deliveryToCustomer,
            'Delivery Month': r.deliveryMonth,
            'Delivery year': r.deliveryYear,
            'Order Date': r.orderDate,
            'ASM': r.asm,
            'Retail Claim': r.retailClaim,
            'Retail Rule Amount': r.retailRule,
            'Retail Claim Status': r.retailClaimStatus,
            'Retail Rule Remarks (1st)': r.retailRuleRemarks1st,
            'Retail Rule Remarks (Final Lot)': r.retailRuleRemarksFinal,
            'Loyalty Claim': r.loyaltyClaim,
            'Loyalty Amount': r.loyaltyAmount,
            'Loyalty Claim Status': r.loyaltyClaimStatus,
            'Loyalty Claim Remarks (1st Lot)': r.loyaltyClaimRemarks1st,
            'Loyalty Claim Remarks (Final)': r.loyaltyClaimRemarksFinal,
            'Corporate Claim': r.corporateClaim,
            'Corporate Type': r.corporateType,
            'Corporate Registered Name': r.corporateRegisteredName,
            'Corporate Amount': r.corporateAmount,
            'Corporate Claim Status': r.corporateClaimStatus,
            'Corporate Claim Remarks (1st)': r.corporateClaimRemarks1st,
            'Corporate Claim Remarks (Final Lot)': r.corporateClaimRemarksFinal,
            'Exchange Claim': r.exchangeClaim,
            'Exchange Amount': r.exchangeAmount,
            'Exchange Claim Status': r.exchangeClaimStatus,
            'Exchange Claim Remarks (1st Lot)': r.exchangeClaimRemarks1st,
            'Exchange Claim Remarks (Final Lot)': r.exchangeClaimRemarksFinal,
            'Others Claim': r.othersClaim,
            'Other Claim Type': r.otherClaimType,
            'Other Claim Amount': r.otherClaimAmount,
            'Other Claim Status': r.otherClaimStatus,
            'Other Claim Remarks (1st Lot)': r.otherClaimRemarks1st,
            'Other Claim Remarks (Final Lot)': r.otherClaimRemarksFinal,
            'Dealer Remarks (1st Lot)': r.dealerRemarks1st,
            'Dealer Remarks (Final Lot)': r.dealerRemarksFinal,
        }));

        if (format === 'xlsx') {
            const worksheet = XLSX.utils.json_to_sheet(data);
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, 'Final Review');
            const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', 'attachment; filename=final_review.xlsx');
            return res.send(buffer);
        } else if (format === 'pdf') {
            const PDFDocument = require('pdfkit');
            const doc = new PDFDocument({ margin: 20, size: 'A4', layout: 'landscape' });
            res.setHeader('Content-Disposition', 'attachment; filename="final_review_export.pdf"');
            res.setHeader('Content-Type', 'application/pdf');
            doc.pipe(res);

            doc.fontSize(16).font('Helvetica-Bold').text('Final Review Export', { align: 'center' });
            doc.fontSize(9).font('Helvetica').text(`Generated: ${new Date().toLocaleString()} | Total: ${records.length} records`, { align: 'center' });
            doc.moveDown();

            const formatDate = (date) => date ? new Date(date).toLocaleDateString() : '-';
            const fv = (val) => val !== undefined && val !== null && val !== '' ? String(val).substring(0, 50) : '-';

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
                    { t: 'Upload 1', w: 40, bold: true }, { t: fv(r.uploadData1stLot), w: 65 },
                    { t: 'Upload Final', w: 45, bold: true }, { t: fv(r.uploadDataFinalLot), w: 67 }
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
            return;
        }

        res.status(400).json({ message: 'Invalid format' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
