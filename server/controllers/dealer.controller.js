const { Dealer } = require('../models');
const ExcelJS = require('exceljs');
const fs = require('fs');

const getDealers = async (req, res) => {
    try {
        let { search, region, status, sort, page, limit } = req.query;

        page = parseInt(page) || 1;
        limit = parseInt(limit) || 10;
        const skip = (page - 1) * limit;

        let query = {};

        if (search) {
            query.$or = [
                { dealerName: { $regex: search, $options: 'i' } },
                { dealerCode: { $regex: search, $options: 'i' } },
                { city: { $regex: search, $options: 'i' } }
            ];
        }

        const filterableFields = ['dealerName', 'dealerCode', 'email', 'zone', 'marketingDAP', 'asm', 'companyName'];
        filterableFields.forEach(field => {
            if (req.query[field]) {
                query[field] = { $regex: req.query[field], $options: 'i' };
            }
        });

        if (region) query.region = region;
        if (status) query.status = status;

        let sortOption = { createdAt: -1 };
        if (sort) {
            const [field, order] = sort.split(':');
            sortOption = { [field]: order === 'desc' ? -1 : 1 };
        }

        const stats = await Dealer.find(query);
        const total = await Dealer.countDocuments(query);
        const dealers = await Dealer.find(query).sort(sortOption).skip(skip).limit(limit);

        res.json({
            success: true,
            data: dealers,
            pagination: {
                total,
                page,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const getDealerById = async (req, res) => {
    try {
        const dealer = await Dealer.findById(req.params.id);
        if (dealer) {
            res.json({ success: true, data: dealer });
        } else {
            res.status(404).json({ success: false, message: 'Dealer not found' });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const createDealer = async (req, res) => {
    try {
        const dealer = new Dealer(req.body);
        const createdDealer = await dealer.save();
        res.status(201).json({ success: true, data: createdDealer });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

const updateDealer = async (req, res) => {
    try {
        const dealer = await Dealer.findById(req.params.id);
        if (dealer) {
            Object.assign(dealer, req.body);
            const updatedDealer = await dealer.save();
            res.json({ success: true, data: updatedDealer });
        } else {
            res.status(404).json({ success: false, message: 'Dealer not found' });
        }
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

const deleteDealer = async (req, res) => {
    try {
        const result = await Dealer.deleteOne({ _id: req.params.id });
        if (result.deletedCount > 0) {
            res.json({ success: true, message: 'Dealer removed' });
        } else {
            res.status(404).json({ success: false, message: 'Dealer not found' });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const bulkUpdateDealers = async (req, res) => {
    try {
        const { ids, updates } = req.body;
        await Dealer.updateMany({ _id: { $in: ids } }, { $set: updates });
        res.json({ success: true, message: `Updated ${ids.length} dealers` });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const bulkDeleteDealers = async (req, res) => {
    try {
        const { ids } = req.body;
        await Dealer.deleteMany({ _id: { $in: ids } });
        res.json({ success: true, message: `Deleted ${ids.length} dealers` });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const importDealers = async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    try {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(req.file.buffer);
        const sheet = workbook.worksheets[0];
        const rawData = [];
        sheet.eachRow((row, rowNum) => {
            if (rowNum === 1) return;
            const obj = {};
            row.eachCell((cell, colNum) => {
                const header = sheet.getRow(1).getCell(colNum).value;
                if (header) obj[header] = cell.value;
            });
            rawData.push(obj);
        });

        let successCount = 0;
        let failedCount = 0;
        let updatedCount = 0;
        let errors = [];

        for (const [index, row] of rawData.entries()) {
            const rowNum = index + 2; // +1 for 0-index, +1 for header


            const data = {
                dealerCode: row['Code'] || row['Dealer Code'] || row['dealerCode'],
                dealerName: row['Dealer Info'] || row['Dealer Name'] || row['dealerName'],
                email: row['Email'] || row['Email ID'] || row['email'],
                phone: row['Phone'] || row['phone'],
                region: row['Region'] || row['region'],
                zone: row['Zone'] || row['zone'],
                marketingDAP: row['Marketing DAP'] || row['marketingDAP'],
                asm: row['ASM'] || row['asm'],
                companyName: row['Dealer Company Name'] || row['companyName'],
                city: row['City'] || row['city'],
                status: row['Status'] || row['status'] || 'Pending',
                performance: {
                    rating: row['Rating'] || row['rating'] || 0,
                    monthlySales: 0,
                    target: 0
                }
            };

            if (!data.dealerCode || !data.dealerName || !data.email) {
                failedCount++;
                errors.push({ row: rowNum, error: 'Missing required fields (Code, Name, or Email)', data: row });
                continue;
            }

            const existing = await Dealer.findOne({ dealerCode: data.dealerCode });
            if (existing) {
                Object.assign(existing, data);
                await existing.save();
                updatedCount++;
            } else {
                await Dealer.create(data);
                successCount++;
            }
        }

        res.json({
            success: true,
            summary: {
                total: rawData.length,
                inserted: successCount,
                updated: updatedCount,
                failed: failedCount,
                failedRows: errors
            }
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'File processing failed', error: error.message });
    }
};

const exportDealers = async (req, res) => {
    try {
        const { region, status, search, format } = req.query;
        let query = {};
        if (region) query.region = region;
        if (status) query.status = status;
        if (search) {
            query.$or = [
                { dealerName: { $regex: search, $options: 'i' } },
                { dealerCode: { $regex: search, $options: 'i' } }
            ];
        }

        const dealers = await Dealer.find(query).select('-_id -__v -createdAt -updatedAt');

        if (format === 'pdf') {
            const PDFDocument = require('pdfkit');
            const doc = new PDFDocument({ margin: 20, size: 'A4', layout: 'landscape' });

            res.setHeader('Content-Disposition', 'attachment; filename="dealers_export.pdf"');
            res.setHeader('Content-Type', 'application/pdf');

            doc.pipe(res);

            doc.fontSize(16).font('Helvetica-Bold').text('Dealers Report', { align: 'center' });
            doc.fontSize(9).font('Helvetica').text(`Generated: ${new Date().toLocaleString()} | Total: ${dealers.length} records`, { align: 'center' });
            doc.moveDown();

            const formatDate = (date) => date ? new Date(date).toLocaleDateString() : '-';
            const fv = (val) => val !== undefined && val !== null && val !== '' ? String(val).substring(0, 30) : '-';

            const drawTableRow = (y, cells, bgColor = null) => {
                let x = 20;
                doc.fontSize(7);
                cells.forEach((cell) => {
                    if (bgColor) {
                        doc.rect(x, y, cell.w, 14).fillAndStroke(bgColor, '#94a3b8');
                        doc.fillColor('black');
                    } else {
                        doc.rect(x, y, cell.w, 14).stroke('#d1d5db');
                    }
                    doc.font(cell.bold ? 'Helvetica-Bold' : 'Helvetica');
                    doc.text(cell.t || '-', x + 3, y + 3, { width: cell.w - 6, height: 12, lineBreak: false });
                    x += cell.w;
                });
                doc.fillColor('black');
                return y + 14;
            };

            dealers.forEach((d, idx) => {
                if (doc.y > 420) doc.addPage();

                doc.rect(20, doc.y, 802, 16).fill('#1e3a5f');
                doc.fillColor('white').fontSize(9).font('Helvetica-Bold');
                doc.text(`#${idx + 1} | ${fv(d.dealerName)} (${fv(d.dealerCode)}) | Status: ${fv(d.status)}`, 25, doc.y + 4);
                doc.fillColor('black').y += 20;

                let y = doc.y;

                y = drawTableRow(y, [
                    { t: 'Company', w: 60, bold: true }, { t: fv(d.companyName), w: 140 },
                    { t: 'Email', w: 45, bold: true }, { t: fv(d.email), w: 160 },
                    { t: 'Phone', w: 45, bold: true }, { t: fv(d.phone), w: 100 },
                    { t: 'Contact', w: 50, bold: true }, { t: fv(d.contactPerson), w: 102 },
                    { t: 'Region', w: 50, bold: true }, { t: fv(d.region), w: 50 }
                ], '#e2e8f0');

                y = drawTableRow(y, [
                    { t: 'Zone', w: 45, bold: true }, { t: fv(d.zone), w: 100 },
                    { t: 'ASM', w: 35, bold: true }, { t: fv(d.asm), w: 120 },
                    { t: 'City', w: 35, bold: true }, { t: fv(d.city), w: 100 },
                    { t: 'Marketing DAP', w: 80, bold: true }, { t: fv(d.marketingDAP), w: 70 },
                    { t: 'Status', w: 45, bold: true }, { t: fv(d.status), w: 72 },
                    { t: 'Rating', w: 45, bold: true }, { t: fv(d.performance?.rating), w: 55 }
                ], '#e2e8f0');

                y = drawTableRow(y, [
                    { t: 'DAP Start', w: 60, bold: true }, { t: formatDate(d.dapStartDate), w: 80 },
                    { t: 'DAP End', w: 55, bold: true }, { t: formatDate(d.dapEndDate), w: 80 },
                    { t: 'Monthly Sales', w: 75, bold: true }, { t: fv(d.performance?.monthlySales), w: 70 },
                    { t: 'Target', w: 45, bold: true }, { t: fv(d.performance?.target), w: 70 },
                    { t: 'Address', w: 50, bold: true }, { t: fv(d.address), w: 217 }
                ], '#e2e8f0');

                y += 2;
                doc.rect(20, y, 802, 12).fill('#6366f1');
                doc.fillColor('white').fontSize(7).font('Helvetica-Bold').text('REMINDER EMAILS', 25, y + 3);
                doc.fillColor('black');
                y += 13;

                y = drawTableRow(y, [
                    { t: 'Email 1', w: 50, bold: true }, { t: fv(d.reminderEmail1), w: 145 },
                    { t: 'Email 2', w: 50, bold: true }, { t: fv(d.reminderEmail2), w: 145 },
                    { t: 'Email 3', w: 50, bold: true }, { t: fv(d.reminderEmail3), w: 145 },
                    { t: 'Email 4', w: 50, bold: true }, { t: fv(d.reminderEmail4), w: 85 },
                    { t: 'Email 5', w: 50, bold: true }, { t: fv(d.reminderEmail5), w: 82 }
                ]);

                doc.y = y + 12;
            });

            doc.end();

        } else {
            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Dealers');

            worksheet.columns = [
                { header: 'Dealer Info', key: 'dealerName', width: 25 },
                { header: 'Email', key: 'email', width: 25 },
                { header: 'Code', key: 'dealerCode', width: 15 },
                { header: 'Region', key: 'region', width: 15 },
                { header: 'Status', key: 'status', width: 15 },
                { header: 'Rating', key: 'rating', width: 10 }
            ];

            dealers.forEach(d => {
                worksheet.addRow({
                    dealerName: d.dealerName,
                    email: d.email,
                    dealerCode: d.dealerCode,
                    region: d.region,
                    status: d.status,
                    rating: d.performance?.rating || 0
                });
            });

            const buffer = await workbook.xlsx.writeBuffer();

            res.setHeader('Content-Disposition', 'attachment; filename="dealers_export.xlsx"');
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.send(buffer);
        }

    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = {
    getDealers,
    getDealerById,
    createDealer,
    updateDealer,
    deleteDealer,
    bulkUpdateDealers,
    bulkDeleteDealers,
    importDealers,
    exportDealers
};
