const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const ROLES = ['dealer', 'auditor', 'admin'];

const dealerSchema = new mongoose.Schema({
    dealerCode: { type: String, required: true, unique: true },
    dealerName: { type: String, required: true },
    contactPerson: { type: String },
    phone: { type: String },
    email: { type: String, required: true },
    region: { type: String, enum: ['North', 'South', 'East', 'West', 'Central'], default: 'North' },
    zone: { type: String },
    marketingDAP: { type: String },
    asm: { type: String },
    companyName: { type: String },
    reminderEmail1: { type: String },
    reminderEmail2: { type: String },
    reminderEmail3: { type: String },
    reminderEmail4: { type: String },
    reminderEmail5: { type: String },
    dapStartDate: { type: Date },
    dapEndDate: { type: Date },
    city: { type: String },
    address: { type: String },
    status: { type: String, enum: ['Active', 'Inactive', 'Pending'], default: 'Pending' },
    performance: {
        monthlySales: { type: Number, default: 0 },
        target: { type: Number, default: 0 },
        rating: { type: Number, min: 0, max: 5, default: 0 }
    }
}, { timestamps: true });

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: {
        type: String,
        enum: ROLES,
        required: true,
        default: 'dealer'
    },
    dealerCode: { type: String },
    refreshToken: { type: String },
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null }
}, { timestamps: true });

userSchema.pre('save', async function (next) {
    if (this.isModified('password')) {
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
    }
    if (this.isModified('refreshToken') && this.refreshToken && !this.refreshToken.startsWith('$2')) {
        this.refreshToken = await bcrypt.hash(this.refreshToken, 10);
    }
    next();
});

userSchema.methods.matchPassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

const Dealer = mongoose.model('Dealer', dealerSchema);
const User = mongoose.model('User', userSchema);

const SalesRecord = require('./SalesRecord');
const ClaimsRecord = require('./ClaimsRecord');
const RTORecord = require('./RTORecord');

module.exports = {
    ROLES,
    Dealer,
    User,
    SalesRecord,
    ClaimsRecord,
    RTORecord
};
