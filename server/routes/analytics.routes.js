const express = require("express");
const router = express.Router();
// const { Dealer } = require('../models');
const { Dealer, SalesRecord } = require('../models');
const { protect } = require("../middleware/auth.middleware");

router.get("/", protect, async (req, res) => {
  try {
    // Extract filter parameters
    const { status, chasisNumber, dealerCode, outlet, zone } = req.query;

    // Build filter query for sales records (supports multiple values via comma-separated strings)
    let filter = {};

    if (status) {
      const statuses = status.split(",").map((s) => s.trim());
      filter.status = statuses.length > 1 ? { $in: statuses } : statuses[0];
    }
    if (chasisNumber)
      filter.chasisNumber = { $regex: chasisNumber, $options: "i" };
    if (dealerCode) {
      const codes = dealerCode.split(",").map((d) => d.trim());
      filter.dealerCode = codes.length > 1 ? { $in: codes } : codes[0];
    }
    if (outlet) {
      const outlets = outlet.split(",").map((o) => o.trim());
      filter.outlet = outlets.length > 1 ? { $in: outlets } : outlets[0];
    }
    if (zone) {
      const zones = zone.split(",").map((z) => z.trim());
      filter.zone = zones.length > 1 ? { $in: zones } : zones[0];
    }

        const dealerFilter = {};

        const totalDealers = await Dealer.countDocuments(dealerFilter);
        const activeDealers = await Dealer.countDocuments({ ...dealerFilter, status: 'Active' });
        const inactiveDealers = await Dealer.countDocuments({ ...dealerFilter, status: 'Inactive' });

    const byRegion = await Dealer.aggregate([
      { $match: dealerFilter },
      { $group: { _id: '$region', count: { $sum: 1 } } }
    ]);

    const avgRating = await Dealer.aggregate([
      { $match: dealerFilter },
      { $group: { _id: null, avg: { $avg: '$performance.rating' } } }
    ]);

    // Document verification stats from unified SalesRecord
    const salesStats = await SalesRecord.aggregate([
      { $match: filter }, // Apply filters here
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
      {
        $sort: { count: -1 }, // Sort by count descending
      },
    ]);

    // Convert to a more friendly format for frontend
    const documentStats = salesStats.map((stat) => ({
      status: stat._id || "Unknown",
      count: stat.count,
    }));

    // Also provide a summary object for backward compatibility
    const documentStatsMap = salesStats.reduce((acc, curr) => {
      acc[curr._id] = curr.count;
      return acc;
    }, {});

    const documentStatsSummary = {
      totalRecords: salesStats.reduce((sum, stat) => sum + stat.count, 0),
      byStatus: documentStatsMap,
    };

        // Model Wise Sales Trend Aggregation
        const modelStats = await SalesRecord.aggregate([
            { $match: filter }, // apply filters
            {
                $group: {
                    _id: '$model',
                    count: { $sum: 1 },
                    retail: {
                        $sum: { $cond: [{ $eq: ['$retailClaim', 'Yes'] }, 1, 0] }
                    },
                    loyalty: {
                        $sum: { $cond: [{ $eq: ['$loyaltyClaim', 'Yes'] }, 1, 0] }
                    },
                    corporate: {
                        $sum: { $cond: [{ $eq: ['$corporateClaim', 'Yes'] }, 1, 0] }
                    },
                    exchange: {
                        $sum: { $cond: [{ $eq: ['$exchangeClaim', 'Yes'] }, 1, 0] }
                    }
                }
            },
            {
                $sort: { count: -1 } // Sort by most popular models
            }
        ]);

        const modelWiseData = modelStats.map(stat => ({
            name: stat._id || 'Unknown',
            count: stat.count,
            retail: stat.retail,
            loyalty: stat.loyalty,
            corporate: stat.corporate,
            exchange: stat.exchange
        })).filter(model => model.name !== 'Unknown'); // Filter out empty model strings for graph clarity

        // Projection vs Approved Amount Aggregation (By Month/Year)
        const projectionStats = await SalesRecord.aggregate([
            { $match: filter }, // apply filters
            {
                $group: {
                    _id: { month: '$deliveryMonth', year: '$deliveryYear' },
                    projection: { $sum: 1 }, // Total records for the month
                    approved: {
                        $sum: {
                            $cond: [{
                                $in: ['$status', [
                                    'Approved - First Lot',
                                    'Approved - Final Lot',
                                    'Final Processing Done'
                                ]]
                            }, 1, 0] // Count only if in an approved state
                        }
                    }
                }
            },
            {
                $sort: { '_id.year': 1, '_id.month': 1 } // Sort Chronologically older->newer
            }
        ]);

        const formatMonthYear = (monthIdx, year) => {
            if (monthIdx === null || monthIdx === undefined || !year) return 'Unknown';
            const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const shortYear = year.toString().slice(-2);
            return `${shortMonths[monthIdx]} ${shortYear}`;
        };

        const projectionDataArr = projectionStats
            .filter(stat => stat._id.month !== null && stat._id.year !== null)
            .map(stat => ({
                name: formatMonthYear(stat._id.month, stat._id.year),
                projection: stat.projection,
                approved: stat.approved
            }));

        // -----------------------------------------------------
        // Pie Chart Aggregations (Claim Status Overviews)
        // -----------------------------------------------------
        const approvedStatuses = ['Approved - First Lot', 'Approved - Final Lot', 'Final Processing Done'];
        const holdStatuses = ['Hold - First Lot', 'Hold - Final Lot'];
        const rejectedStatuses = ['Returned - Final Lot', 'Time Barred', 'Time Barred - Second Lot', 'Rejected', 'Cancelled'];

        const pieStatsArray = await SalesRecord.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: null,
                    // Loyalty
                    loyaltyApprove: { $sum: { $cond: [{ $and: [{ $eq: ['$loyaltyClaim', 'Yes'] }, { $in: ['$status', approvedStatuses] }] }, 1, 0] } },
                    loyaltyHold: { $sum: { $cond: [{ $and: [{ $eq: ['$loyaltyClaim', 'Yes'] }, { $in: ['$status', holdStatuses] }] }, 1, 0] } },
                    loyaltyRejected: { $sum: { $cond: [{ $and: [{ $eq: ['$loyaltyClaim', 'Yes'] }, { $in: ['$status', rejectedStatuses] }] }, 1, 0] } },
                    loyaltyTotal: { $sum: { $cond: [{ $eq: ['$loyaltyClaim', 'Yes'] }, 1, 0] } },
                    // Exchange
                    exchangeApprove: { $sum: { $cond: [{ $and: [{ $eq: ['$exchangeClaim', 'Yes'] }, { $in: ['$status', approvedStatuses] }] }, 1, 0] } },
                    exchangeHold: { $sum: { $cond: [{ $and: [{ $eq: ['$exchangeClaim', 'Yes'] }, { $in: ['$status', holdStatuses] }] }, 1, 0] } },
                    exchangeRejected: { $sum: { $cond: [{ $and: [{ $eq: ['$exchangeClaim', 'Yes'] }, { $in: ['$status', rejectedStatuses] }] }, 1, 0] } },
                    exchangeTotal: { $sum: { $cond: [{ $eq: ['$exchangeClaim', 'Yes'] }, 1, 0] } },
                    // Retail
                    retailApprove: { $sum: { $cond: [{ $and: [{ $eq: ['$retailClaim', 'Yes'] }, { $in: ['$status', approvedStatuses] }] }, 1, 0] } },
                    retailHold: { $sum: { $cond: [{ $and: [{ $eq: ['$retailClaim', 'Yes'] }, { $in: ['$status', holdStatuses] }] }, 1, 0] } },
                    retailRejected: { $sum: { $cond: [{ $and: [{ $eq: ['$retailClaim', 'Yes'] }, { $in: ['$status', rejectedStatuses] }] }, 1, 0] } },
                    retailTotal: { $sum: { $cond: [{ $eq: ['$retailClaim', 'Yes'] }, 1, 0] } },
                    // Corporate
                    corporateApprove: { $sum: { $cond: [{ $and: [{ $eq: ['$corporateClaim', 'Yes'] }, { $in: ['$status', approvedStatuses] }] }, 1, 0] } },
                    corporateHold: { $sum: { $cond: [{ $and: [{ $eq: ['$corporateClaim', 'Yes'] }, { $in: ['$status', holdStatuses] }] }, 1, 0] } },
                    corporateRejected: { $sum: { $cond: [{ $and: [{ $eq: ['$corporateClaim', 'Yes'] }, { $in: ['$status', rejectedStatuses] }] }, 1, 0] } },
                    corporateTotal: { $sum: { $cond: [{ $eq: ['$corporateClaim', 'Yes'] }, 1, 0] } }
                }
            }
        ]);

        const pieStats = pieStatsArray[0] || {};

        // Helper to formatting the four array sizes safely mapping 'Ineligible/Pending' to the remainder
        const formatPie = (approve, hold, rejected, total) => {
            const counted = (approve || 0) + (hold || 0) + (rejected || 0);
            const pending = Math.max(0, (total || 0) - counted);

            // If completely empty, return default 0s to prevent missing rings
            if (!total) {
                return [
                    { name: 'Approve', value: 0 },
                    { name: 'Hold', value: 0 },
                    { name: 'Ineligible', value: 0 },
                    { name: 'Rejected', value: 0 }
                ];
            }

            return [
                { name: 'Approve', value: approve || 0 },
                { name: 'Hold', value: hold || 0 },
                { name: 'Ineligible', value: pending },
                { name: 'Rejected', value: rejected || 0 }
            ];
        };

        const loyaltyPieData = formatPie(pieStats.loyaltyApprove, pieStats.loyaltyHold, pieStats.loyaltyRejected, pieStats.loyaltyTotal);
        const exchangePieData = formatPie(pieStats.exchangeApprove, pieStats.exchangeHold, pieStats.exchangeRejected, pieStats.exchangeTotal);
        const retailPieData = formatPie(pieStats.retailApprove, pieStats.retailHold, pieStats.retailRejected, pieStats.retailTotal);
        const corporatePieData = formatPie(pieStats.corporateApprove, pieStats.corporateHold, pieStats.corporateRejected, pieStats.corporateTotal);

    res.json({
      success: true,
      data: {
        totalDealers,
        activeDealers,
        inactiveDealers,
        byRegion: byRegion.map((r) => ({
          name: r._id || "Unknown",
          value: r.count,
        })),
        // averageRating: avgRating[0]?.avg?.toFixed(1) || 0,

        averageRating: avgRating[0]?.avg?.toFixed(1) || 0,
        documentStats, // Array of {status, count}
        documentStatsSummary,    // {totalRecords, byStatus}
        modelWiseData,           // Array of model trends
        projectionData: projectionDataArr, // Array of projection vs approved chronologically
        loyaltyPieData,
        exchangePieData,
        retailPieData,
        corporatePieData
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/analytics/filters - Get available filter options
router.get("/filters", protect, async (req, res) => {
  try {
        const { brand } = req.query;
        let filter = {};
        if (brand) {
            filter.brand = brand;
        }

        const statuses = await SalesRecord.distinct('status', filter);
        const dealerCodes = await SalesRecord.distinct('dealerCode', filter);
        const outlets = await SalesRecord.distinct('outlet', filter);
        const zones = await SalesRecord.distinct('zone', filter);

    res.json({
      success: true,
      data: {
        statuses: statuses.filter((s) => s), // Remove null/undefined
        dealerCodes: dealerCodes.filter((d) => d),
        outlets: outlets.filter((o) => o),
        zones: zones.filter((z) => z),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
