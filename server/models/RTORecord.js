const mongoose = require('mongoose');

const rtoRecordSchema = new mongoose.Schema({
    status: {
        type: String,
        enum: [
            'Pending for Submission',
            'Under 1st Lot Review',
            'Processed 1st Lot',
            'Processed 1st Lot - Submission Pending',
            'Rejected - Second Lot Pending',
            'Under Second Lot Review',
            'Approved - First Lot',
            'Under Final Review',
            'Final Processing Done',
            'Time Barred',
            'Time Barred - Second Lot'
        ],
        default: 'Pending for Submission'
    },
    addedTime: { type: Date, default: Date.now },
    submissionDeadline: {
        type: Date,
        default: () => new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)
    },
    secondLotDeadline: { type: Date }, // Auto-set to firstLotRejectedAt + 10 days

    // Submission timestamps
    firstLotSubmittedAt: { type: Date },
    secondLotSubmittedAt: { type: Date },
    firstLotRejectedAt: { type: Date },

    // Approval statuses
    firstLotApprovalStatus: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending'
    },
    finalApprovalStatus: {
        type: String,
        enum: ['pending', 'approved', 'rejected', 'time_barred'],
        default: 'pending'
    },

    approverEmail: { type: String },
    rejectionReason: { type: String },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    rejectedAt: { type: Date },
    reviewComments: { type: String },
    uploadedAt: { type: Date },

    chasisNumber: { type: String },
    customerName: { type: String },
    dealerCode: { type: String, required: true },
    dealerName: { type: String },
    dealerCompanyName: { type: String },
    outlet: { type: String },
    model: { type: String },
    uploadData1stLot: { type: String }, // Document upload for 1st lot
    uploadDataFinalLot: { type: String }, // Document upload for final lot
    variantDescription: { type: String },
    manufacturerDate: { type: Date },
    my: { type: String },
    vy: { type: String },
    vehicleStatus: { type: String },
    zone: { type: String },
    deliveryToCustomer: { type: Date },
    deliveryMonth: { type: Number },
    deliveryYear: { type: Number },
    orderDate: { type: Date },
    asm: { type: String },

    retailClaim: { type: String },
    retailRule: { type: String },
    retailClaimStatus: { type: String },
    retailRuleRemarks1st: { type: String },
    retailRuleRemarksFinal: { type: String },

    loyaltyClaim: { type: String },
    loyaltyAmount: { type: Number, default: 0 },
    loyaltyClaimStatus: { type: String },
    loyaltyClaimRemarks1st: { type: String },
    loyaltyClaimRemarksFinal: { type: String },

    corporateClaim: { type: String },
    corporateType: { type: String },
    corporateRegisteredName: { type: String },
    corporateAmount: { type: Number, default: 0 },
    corporateClaimStatus: { type: String },
    corporateClaimRemarks1st: { type: String },
    corporateClaimRemarksFinal: { type: String },

    exchangeClaim: { type: String },
    exchangeAmount: { type: Number, default: 0 },
    exchangeClaimStatus: { type: String },
    exchangeClaimRemarks1st: { type: String },
    exchangeClaimRemarksFinal: { type: String },

    othersClaim: { type: String },
    otherClaimType: { type: String },
    otherClaimAmount: { type: Number, default: 0 },
    otherClaimStatus: { type: String },
    otherClaimRemarks1st: { type: String },
    otherClaimRemarksFinal: { type: String },

    dealerRemarks1st: { type: String },
    dealerRemarksFinal: { type: String },

    statusHistory: [{
        status: String,
        changedAt: { type: Date, default: Date.now },
        changedBy: String,
        reason: String
    }],

    email: { type: String },
    customId: { type: Number },

    // Family-relationship verdict produced by familyRelationResolver during the
    // audit pipeline. Loose Mixed shape mirrors extracted_data; see
    // server/services/familyRelationResolver.js for the canonical schema.
    relationshipVerdict: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined
    }
}, { timestamps: true });


rtoRecordSchema.index({ dealerCode: 1, status: 1 });
rtoRecordSchema.index({ status: 1, addedTime: -1 });
rtoRecordSchema.index({ deliveryYear: 1, deliveryMonth: 1 });

module.exports = mongoose.model('RTORecord', rtoRecordSchema);
