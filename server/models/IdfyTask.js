const mongoose = require('mongoose');

// The key identifies one record, account, check and set of extracted inputs.
// Only references and the normalized outcome are retained.
const schema = new mongoose.Schema({
    _id: String,
    recordId: { type: mongoose.Schema.Types.ObjectId, required: true },
    accountRef: { type: String, required: true },
    taskId: { type: String, required: true },
    requestId: String,
    outcome: String,
    nextPollAt: Date,
    expiresAt: { type: Date, expires: 0 }
}, { timestamps: true });

schema.index({ accountRef: 1, nextPollAt: 1 });
module.exports = mongoose.model('IdfyTask', schema);
