// NEW ADDITION

const mongoose = require("mongoose");

const ruleEditLogSchema = new mongoose.Schema({
  editedBy: {
    type: String, // User ID or Email
    required: true,
  },
  editedAt: {
    type: Date,
    default: Date.now,
  },
  action: {
    type: String,
    enum: ["Edit", "Approve"],
    required: true,
  },
  previousContent: {
    type: String, // To store diff/history if needed
  },
});

const bulletinSchema = new mongoose.Schema(
  {
    year: {
      type: Number,
      required: true,
    },
    month: {
      type: String,
      required: true, // e.g., "January"
    },
    type: {
      type: String,
      enum: ["Base", "Rule"],
      required: true,
    },
    files: [
      {
        originalName: String,
        filename: String, // stored filename on disk/S3
        path: String,
        uploadedBy: String,
        uploadedAt: {
          type: Date,
          default: Date.now,
        },
        rulesGenerated: {
            type: Boolean,
            default: false,
          },
        generationStatus: {
            type: String,
            enum: ["PENDING", "RUNNING", "DONE"],
            default: "PENDING",
          },
        isLocked: {
            type: Boolean,
            default: false,
          },
        rulesContent: {
            type: String,
            default: ""
          },
        editCount: {
            type: Number,
            default: 0 
          }
      },
    ],
    baseRulesDocPath: String,
    baseRulesJsonPath: String,
    history: [ruleEditLogSchema],
  },
  {
    timestamps: true,
  },
);

// Compound index to ensure uniqueness for Year + Month + Type
bulletinSchema.index({ year: 1, month: 1, type: 1 }, { unique: true });

module.exports = mongoose.model("Bulletin", bulletinSchema);
