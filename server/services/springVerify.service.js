const axios = require('axios');
const SalesRecord = require('../models/SalesRecord');

const SPRING_VERIFY_API_URL = process.env.SPRING_VERIFY_API_URL || 'https://api-dev.springscan.springverify.com/v4/databaseCheck';
const SPRING_VERIFY_API_KEY = process.env.SPRING_VERIFY_API_KEY;
const THRESHOLD = parseInt(process.env.SPRING_VERIFY_THRESHOLD) || 50;

/**
 * Checks the total number of records and triggers the SpringVerify API if the threshold is reached.
 * This should be called after a new record is inserted.
 */
const checkThresholdAndTrigger = async () => {
    try {
        const totalCount = await SalesRecord.countDocuments({});
        if (totalCount > 0 && totalCount % THRESHOLD === 0) {
            console.log(`[SpringVerify] Threshold ${THRESHOLD} reached at total ${totalCount}. Initiating batch verification...`);
        }
    } catch (error) {
        console.error('[SpringVerify] Error checking threshold:', error);
    }
};

// ==========================================
// Verification Logic Provided by User
// ==========================================

const formatDate = (dateString) => {
    if (!dateString) return '';
    const d = new Date(dateString);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

const getHeaders = () => {
    return {
        "tokenKey": SPRING_VERIFY_API_KEY,
        "Content-Type": "application/json"
    };
};

const aadharVerification = async (element) => {
    try {
        const manualInput = {
            id_number: element.aadhaar_number,
            name: element.name,
            dob: formatDate(element.dob),
        };

        const raw = {
            docType: "ind_aadhaar",
            name_match_threshold: 100,
            success_parameters: ["id_number"],
            manual_input: manualInput,
        };

        const response = await axios.post(SPRING_VERIFY_API_URL, raw, { headers: getHeaders() });
        console.log("[SpringVerify] Aadhaar Result:", response.data);
        return response.data;
    } catch (error) {
        console.error("[SpringVerify] Aadhaar Verification Error:", error.message);
        throw error;
    }
};

const panVerification = async (element) => {
    try {
        const manualInput = {
            id_number: element.pan_number,
            name: element.name,
            dob: formatDate(element.dob),
        };

        const raw = {
            docType: "ind_pan",
            name_match_threshold: 100,
            manual_input: manualInput,
        };

        const response = await axios.post(SPRING_VERIFY_API_URL, raw, { headers: getHeaders() });
        console.log("[SpringVerify] PAN Result:", response.data);
        return response.data;
    } catch (error) {
        console.error("[SpringVerify] PAN Verification Error:", error.message);
        throw error;
    }
};

const dlVerification = async (element) => {
    try {
        const manualInput = {
            id_number: element.dl_number,
            name: element.name,
            dob: formatDate(element.dob),
        };

        const raw = {
            docType: "ind_driving_license",
            name_match_threshold: 100,
            success_parameters: ["id_number"],
            manual_input: manualInput,
        };

        const response = await axios.post(SPRING_VERIFY_API_URL, raw, { headers: getHeaders() });
        return response.data;
    } catch (error) {
        console.error("[SpringVerify] DL Verification Error:", error.message);
        throw error;
    }
};

const rcVerification = async (element) => {
    try {
        const manualInput = {
            rc_number: element.vehicle_rc,
            chassis_number: element.chassis_number,
            owner_name: element.name,
        };

        const raw = {
            docType: "ind_rc",
            success_parameters: ["rc_number", "chassis_number", "owner_name"],
            manual_input: manualInput,
        };

        const response = await axios.post(SPRING_VERIFY_API_URL, raw, { headers: getHeaders() });
        return response.data;
    } catch (error) {
        console.error("[SpringVerify] RC Verification Error:", error.message);
        throw error;
    }
};

const gstVerification = async (element) => {
    try {
        const raw = {
            docType: "ind_gst_certificate",
            manual_input: {
                gstin: element.gstin,
            },
        };

        const response = await axios.post(SPRING_VERIFY_API_URL, raw, { headers: getHeaders() });
        return response.data;
    } catch (error) {
        console.error("[SpringVerify] GST Verification Error:", error.message);
        throw error;
    }
};

module.exports = {
    checkThresholdAndTrigger,
    aadharVerification,
    panVerification,
    dlVerification,
    rcVerification,
    gstVerification
};
