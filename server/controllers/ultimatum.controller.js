const ultimatumService = require('../services/ultimatum.service');

/**
 * Send ultimatum to a specific dealer
 * POST /api/ultimatum/send
 * Body: { dealerCode, brand, section, deadlineDays }
 */
const sendUltimatum = async (req, res) => {
    try {
        const { dealerCode, brand, section, deadlineDays } = req.body;

        if (!dealerCode || !brand || !section) {
            return res.status(400).json({
                success: false,
                message: 'Missing required fields: dealerCode, brand, section'
            });
        }

        const result = await ultimatumService.sendUltimatumToDealer(
            dealerCode,
            brand,
            section,
            deadlineDays || 15
        );

        // Emit Socket.IO event if available
        const io = req.app.get('io');
        if (io && result.success) {
            io.emit('ultimatum:sent', {
                dealerCode,
                brand,
                section,
                deadline: result.deadline,
                recordsUpdated: result.recordsUpdated
            });
        }

        return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
        console.error('[Ultimatum Controller] Error in sendUltimatum:', error);
        return res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

/**
 * Send bulk ultimatum to multiple dealers
 * POST /api/ultimatum/bulk
 * Body: { dealerCodes[], brand, section, deadlineDays }
 */
const sendBulkUltimatum = async (req, res) => {
    try {
        const { dealerCodes, brand, section, deadlineDays } = req.body;

        if (!dealerCodes || !Array.isArray(dealerCodes) || dealerCodes.length === 0 || !brand || !section) {
            return res.status(400).json({
                success: false,
                message: 'Missing required fields: dealerCodes (array), brand, section'
            });
        }

        const result = await ultimatumService.sendBulkUltimatum(
            dealerCodes,
            brand,
            section,
            deadlineDays || 15
        );

        // Emit Socket.IO event if available
        const io = req.app.get('io');
        if (io && result.success) {
            dealerCodes.forEach(dealerCode => {
                io.emit('ultimatum:sent', {
                    dealerCode,
                    brand,
                    section
                });
            });
        }

        return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
        console.error('[Ultimatum Controller] Error in sendBulkUltimatum:', error);
        return res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

/**
 * Get ultimatum history for a dealer
 * GET /api/ultimatum/history/:dealerCode?brand=BRAND
 */
const getUltimatumHistory = async (req, res) => {
    try {
        const { dealerCode } = req.params;
        const { brand } = req.query;

        if (!dealerCode || !brand) {
            return res.status(400).json({
                success: false,
                message: 'Missing required parameters: dealerCode, brand'
            });
        }

        const result = await ultimatumService.getUltimatumHistory(dealerCode, brand);

        return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
        console.error('[Ultimatum Controller] Error in getUltimatumHistory:', error);
        return res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

/**
 * Get active ultimatums for a dealer
 * GET /api/ultimatum/active/:dealerCode?brand=BRAND
 */
const getActiveUltimatums = async (req, res) => {
    try {
        const { dealerCode } = req.params;
        const { brand } = req.query;

        if (!dealerCode || !brand) {
            return res.status(400).json({
                success: false,
                message: 'Missing required parameters: dealerCode, brand'
            });
        }

        const result = await ultimatumService.getActiveUltimatums(dealerCode, brand);

        return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
        console.error('[Ultimatum Controller] Error in getActiveUltimatums:', error);
        return res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

module.exports = {
    sendUltimatum,
    sendBulkUltimatum,
    getUltimatumHistory,
    getActiveUltimatums
};
