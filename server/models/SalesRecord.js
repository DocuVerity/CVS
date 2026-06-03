const mongoose = require('mongoose');

const salesRecordSchema = new mongoose.Schema({
    status: {
        type: String,
        enum: [
        "Approved",
        "Rejected",
        "Pending for Submission",   // This is when the record is first created, the auto status                    - DONE  - During Import Record
        "Under 1st Lot Review",     // The document is uploaded for First Lot                                       - DONE  - During FirstLotUpload
        "Processed 1st Lot",
        "Processed 1st Lot - Submission Pending", // Set Status to this when first lot verification failed          - REMAINING TO ADD THIS UPDATE - At VerificationController
        "Rejected - Second Lot Pending",
        "Under Second Lot Review",
        "Approved - First Lot",
        "Under Final Review",       // Set Status when Final Lot Document is uploaded                               - DONE  - During FinalLotUpload
        "Final Processing Done",    // Set Status after processing final lot document no matter the result          - REMAINING TO ADD THIS UPDATE - At VerificationController
        "Time Barred",              // Set Status on Time Barred
        "Time Barred - Second Lot",
        ],
        default: 'Pending for Submission'
    },
    addedTime: { type: Date, default: Date.now },
    submissionDeadline: { type: Date }, // Auto-set to addedTime + 15 days
    secondLotDeadline: { type: Date }, // Auto-set to firstLotRejectedAt + 10 days

    // Submission timestamps
    firstLotSubmittedAt: { type: Date },
    secondLotSubmittedAt: { type: Date },
    firstLotRejectedAt: { type: Date },
    finalLotRejectedAt: { type: Date },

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
    firstLotRejectionReason: { type: String },
    finalLotRejectionReason: { type: String },

    chasisNumber: { type: String, required: true, unique: true },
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

    // customerVerification: { type: Boolean, default: null },
    // vehicleVerification: { type: Boolean, default: null },
    // documentVerification: { type: Boolean, default: null },
    // claimVerification: { type: Boolean, default: null },

    email: { type: String },
    customId: { type: Number },
    // Document Verification & Approval Workflow Fields
    submissionDeadline: {
        type: Date,
        default: () => new Date(Date.now() + 14 * 24 * 60 * 60 * 1000) // 14 days from creation
    },
    deadline2ndLot: { type: Date },
    uploadedAt: { type: Date }, // Time when the dealer uploaded the document
    uploadDataFinalLot: { type: String }, // S3 URL for final lot document
    // Approval Metadata
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    rejectedAt: { type: Date },
    reviewComments: { type: String },
    extracted_data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    processing_pile: {
      type: String,
      enum: ["pending", "automatic", "manual"],
      default: "pending",
    },
    // ================= VERIFICATION FIELDS =================
    customer_verification: {
      type: String,
      enum: ["pending", "valid", "invalid"],
      default: "pending",
    },
    vehicle_verification: {
      type: String,
      enum: ["pending", "valid", "inconsistent"],
      default: "pending",
    },
    document_verification: {
      type: String,
      enum: ["pending", "completed"],
      default: "pending",
    },
    claim_verification: {
      type: String,
      enum: ["pending", "completed"],
      default: "pending",
    },
    verification_status: {
      type: String,
      enum: ["pending", "completed"],
      default: "pending",
    },
    verification_result: {
      customer_verification_result: { type: String },
      vehicle_verification_result: { type: String },
      document_verification_result: { type: String },
      exchange_eligibility: { type: Boolean, default: false },
      loyalty_eligibility: { type: Boolean, default: false },
      claim_eligibility: { type: Boolean, default: false }
    },

    approved_claims: {
      retail_claim_approved: { type: Number, default: 0 },
      corporate_claim_approved: { type: Number, default: 0 },
      loyalty_claim_approved: { type: Number, default: 0 },
      exchange_claim_approved: { type: Number, default: 0 }
    },

    // Family-relationship verdict produced by familyRelationResolver during the
    // audit pipeline. Loose Mixed shape mirrors extracted_data; see
    // server/services/familyRelationResolver.js for the canonical schema.
    relationshipVerdict: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined
    },
}, { timestamps: true });

salesRecordSchema.index({ dealerCode: 1, status: 1 });
salesRecordSchema.index({ status: 1, addedTime: -1 });
salesRecordSchema.index({ deliveryYear: 1, deliveryMonth: 1 });

module.exports = mongoose.model('SalesRecord', salesRecordSchema);
