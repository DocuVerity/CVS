const mongoose = require('mongoose');

const schema = new mongoose.Schema({
    _id: { type: String, required: true },
    vendor: { type: String, required: true },
    encryptedSettings: { type: String, required: true, select: false }
}, { collection: 'verification_vendor_config', timestamps: true });

module.exports = mongoose.model('VerificationVendorConfig', schema);
