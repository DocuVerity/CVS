const mongoose = require('mongoose');

const finalRecordSchema = new mongoose.Schema({
    status: { type: String, default: 'Pending' },
    addedTime: { type: Date, default: Date.now },
    chasisNumber: { type: String, required: true, unique: true },
    customerName: { type: String },
    dealerCode: { type: String, required: true },
    dealerName: { type: String },
    dealerCompanyName: { type: String },
    outlet: { type: String },
    model: { type: String },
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

    // Upload Documents
    uploadData1stLot: { type: String },
    uploadDataFinalLot: { type: String },

    // Retail Claims
    retailClaim: { type: String },
    retailRule: { type: String },
    retailClaimStatus: { type: String },
    retailRuleRemarks1st: { type: String },
    retailRuleRemarksFinal: { type: String },

    // Loyalty Claims
    loyaltyClaim: { type: String },
    loyaltyAmount: { type: Number, default: 0 },
    loyaltyClaimStatus: { type: String },
    loyaltyClaimRemarks1st: { type: String },
    loyaltyClaimRemarksFinal: { type: String },

    // Corporate Claims
    corporateClaim: { type: String },
    corporateType: { type: String },
    corporateRegisteredName: { type: String },
    corporateAmount: { type: Number, default: 0 },
    corporateClaimStatus: { type: String },
    corporateClaimRemarks1st: { type: String },
    corporateClaimRemarksFinal: { type: String },

    // Exchange Claims
    exchangeClaim: { type: String },
    exchangeAmount: { type: Number, default: 0 },
    exchangeClaimStatus: { type: String },
    exchangeClaimRemarks1st: { type: String },
    exchangeClaimRemarksFinal: { type: String },

    // Other Claims
    othersClaim: { type: String },
    otherClaimType: { type: String },
    otherClaimAmount: { type: Number, default: 0 },
    otherClaimStatus: { type: String },
    otherClaimRemarks1st: { type: String },
    otherClaimRemarksFinal: { type: String },

    // Dealer Remarks
    dealerRemarks1st: { type: String },
    dealerRemarksFinal: { type: String },

    email: { type: String },
    customId: { type: Number }
}, { timestamps: true });

module.exports = mongoose.model('FinalRecord', finalRecordSchema);
