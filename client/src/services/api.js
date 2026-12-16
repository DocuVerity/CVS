import axios from 'axios';

const api = axios.create({
    baseURL: import.meta.env.VITE_EC2_API
        ? `${import.meta.env.VITE_EC2_API.trim()}:5000/api`
        : (import.meta.env.VITE_API_URL || 'https://zoho-portal-management-system.onrender.com/api'),
});

api.interceptors.request.use(
    (config) => {
        const userInfo = localStorage.getItem('userInfo');
        if (userInfo) {
            const token = JSON.parse(userInfo).token;
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => Promise.reject(error)
);

export const getDealers = (params) => api.get('/dealers', { params });
export const getDealer = (id) => api.get(`/dealers/${id}`);
export const createDealer = (data) => api.post('/dealers', data);
export const updateDealer = (id, data) => api.put(`/dealers/${id}`, data);
export const deleteDealer = (id) => api.delete(`/dealers/${id}`);
export const bulkUpdate = (ids, updates) => api.post('/dealers/bulk-update', { ids, updates });
export const bulkDelete = (ids) => api.post('/dealers/bulk-delete', { ids });
export const importDealers = (formData) => api.post('/dealers/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
});
// export const getAnalytics = () => api.get('/analytics');
export const getAnalytics = (params) => api.get('/analytics', { params });
export const getAnalyticsFilters = () => api.get('/analytics/filters');
export const exportDealersRequest = (params) => api.get('/dealers/export', { params, responseType: 'blob' });

// Unified Sales API (No longer brand-specific - uses authorizeBrand)
export const getSalesRecords = (params) => api.get('/sales-records', { params });
export const createSalesRecord = (data) => api.post('/sales-records', data);
export const updateSalesRecord = (id, data) => api.put(`/sales-records/${id}`, data);
export const deleteSalesRecord = (id) => api.delete(`/sales-records/${id}`);
export const bulkDeleteSales = (ids) => api.post('/sales-records/bulk-delete', { ids });
export const importSalesRecords = (formData) => api.post('/sales-records/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
});
export const exportSalesRecordsRequest = (params) => api.get('/sales-records/export', { params, responseType: 'blob' });

// Unified Claims API
export const getClaimsRecords = (params) => api.get('/claims-records', { params });
export const createClaimsRecord = (data) => api.post('/claims-records', data);
export const updateClaimsRecord = (id, data) => api.put(`/claims-records/${id}`, data);
export const deleteClaimsRecord = (id) => api.delete(`/claims-records/${id}`);
export const bulkDeleteClaims = (ids) => api.post('/claims-records/bulk-delete', { ids });
export const importClaimsRecords = (formData) => api.post('/claims-records/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
});
export const exportClaimsRecordsRequest = (params) => api.get('/claims-records/export', { params, responseType: 'blob' });

// Unified RTO API
export const getRTORecords = (params) => api.get('/rto-records', { params });
export const createRTORecord = (data) => api.post('/rto-records', data);
export const updateRTORecord = (id, data) => api.put(`/rto-records/${id}`, data);
export const deleteRTORecord = (id) => api.delete(`/rto-records/${id}`);
export const bulkDeleteRTO = (ids) => api.post('/rto-records/bulk-delete', { ids });
export const importRTORecords = (formData) => api.post('/rto-records/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
});
export const exportRTORecordsRequest = (params) => api.get('/rto-records/export', { params, responseType: 'blob' });

// Ultimatum API
export const sendUltimatum = (data) => api.post('/ultimatum/send', data);
export const sendBulkUltimatum = (data) => api.post('/ultimatum/bulk', data);
export const getUltimatumHistory = (dealerCode, brand) => api.get(`/ultimatum/history/${dealerCode}`, { params: { brand } });
export const getActiveUltimatums = (dealerCode, brand) => api.get(`/ultimatum/active/${dealerCode}`, { params: { brand } });

// Dealer-specific APIs
export const getDealerSalesRecords = (params) => api.get('/sales-records/dealer/records', { params });

// Unified document endpoints
export const uploadDealerFirstLot = (recordId, data) => {
    const route = window.location.pathname.toLowerCase().includes('/rto') ? '/rto-records' : '/sales-records';
    return api.post(`${route}/${recordId}/upload-first-lot`, data);
};
export const uploadFinalLotDocument = (recordId, data) => {
    const route = window.location.pathname.toLowerCase().includes('/rto') ? '/rto-records' : '/sales-records';
    return api.post(`${route}/${recordId}/upload-final-lot`, data);
};

export const getDocumentViewUrl = (recordId, type = 'first') => {
    const route = window.location.pathname.toLowerCase().includes('/rto') ? '/rto-records' : '/sales-records';
    return api.get(`${route}/${recordId}/document/view`, { params: { type } });
};
export const deleteDocument = (recordId) => {
    const route = window.location.pathname.toLowerCase().includes('/rto') ? '/rto-records' : '/sales-records';
    return api.delete(`${route}/${recordId}/document`);
};

// Approval Workflow APIs
const getRouteBase = () => window.location.pathname.toLowerCase().includes('/rto') ? '/rto-records' : '/sales-records';
export const approveFirstLot = (id, comments) => api.put(`${getRouteBase()}/${id}/approve-first`, { comments });
export const rejectFirstLot = (id, comments) => api.put(`${getRouteBase()}/${id}/reject-first`, { rejectionReason: comments });
export const approveFinalLot = (id, comments) => api.put(`${getRouteBase()}/${id}/approve-second`, { comments });
export const rejectFinalLot = (id, comments) => api.put(`${getRouteBase()}/${id}/reject-second`, { rejectionReason: comments });
export const stepBackFinalLot = (id) => api.put(`${getRouteBase()}/${id}/status`, { action: 'stepBackFinalTo1stLotReview' });

// Auditors (admin-only CRUD)
export const listAuditors = () => api.get('/auditors');
export const createAuditor = (data) => api.post('/auditors', data);
export const resetAuditorPassword = (id, password) => api.put(`/auditors/${id}/password`, { password });
export const deleteAuditor = (id) => api.delete(`/auditors/${id}`);

// Setup state
export const getSetupState = () => api.get('/setup');
export const getUploadGate = () => api.get('/setup/upload-gate');
export const setSetupStep = (step, value) => api.post('/setup/step', { step, value });

// Engine config
export const getEngineConfig = () => api.get('/engine');
export const updateEngineConfig = (patch) => api.put('/engine', patch);
export const updateAwsCredentials = (creds) => api.put('/engine/aws', creds);
export const validateAwsCredentials = () => api.post('/engine/validate');
export const switchEngine = (engine) => api.post('/engine/switch', { engine });

// Rules
export const listRules = (params) => api.get('/rules', { params });
export const getRule = (id) => api.get(`/rules/${id}`);
export const createRule = (data) => api.post('/rules', data);
export const updateRule = (id, data) => api.put(`/rules/${id}`, data);
export const deleteRule = (id) => api.delete(`/rules/${id}`);
export const reorderRules = (items) => api.post('/rules/reorder', { items });
export const testRules = (payload) => api.post('/rules/test', payload);
export const exportRulesUrl = () => `${api.defaults.baseURL}/rules/export`;
export const importRules = (rules, replace = false) => api.post('/rules/import', { rules, replace });

// Field definitions
export const listFieldDefs = () => api.get('/field-definitions');
export const createFieldDef = (data) => api.post('/field-definitions', data);
export const updateFieldDef = (id, data) => api.put(`/field-definitions/${id}`, data);
export const deleteFieldDef = (id) => api.delete(`/field-definitions/${id}`);

// Taxonomy
export const getTaxonomy = () => api.get('/taxonomy');
export const updateTaxonomy = (patch) => api.put('/taxonomy', patch);

// Rule Schema Definition (meta-schema — what a rule looks like for this brand)
export const getRuleSchema = () => api.get('/rule-schema');
export const updateRuleSchema = (patch) => api.put('/rule-schema', patch);
export const resetRuleSchema = () => api.post('/rule-schema/reset');

// Document Guidelines (what documents to extract, their fields and validity checks)
export const getDocumentGuidelines = () => api.get('/document-guidelines');
export const updateDocumentGuidelines = (patch) => api.put('/document-guidelines', patch);
export const resetDocumentGuidelines = () => api.post('/document-guidelines/reset');
export const getCheckLibrary = () => api.get('/document-guidelines/check-library');

// Verification Checks (customer / vehicle / document verification formulas)
export const getVerificationChecks = () => api.get('/verification-rollups');
export const updateVerificationChecks = (patch) => api.put('/verification-rollups', patch);
export const resetVerificationChecks = () => api.post('/verification-rollups/reset');
export const getRollupOperatorLibrary = () => api.get('/verification-rollups/operator-library');
// Backward-compat aliases (old imports)
export const getVerificationRollups = getVerificationChecks;
export const updateVerificationRollups = updateVerificationChecks;
export const resetVerificationRollups = resetVerificationChecks;

// Claim Approvals (formerly Claim Eligibilities — per-claim approval formulas)
export const getClaimApprovals = () => api.get('/claim-eligibilities');
export const updateClaimApprovals = (patch) => api.put('/claim-eligibilities', patch);
export const resetClaimApprovals = () => api.post('/claim-eligibilities/reset');
// Backward-compat aliases
export const getClaimEligibilities = getClaimApprovals;
export const updateClaimEligibilities = updateClaimApprovals;
export const resetClaimEligibilities = resetClaimApprovals;

// EC2 fleet
export const getFleet = () => api.get('/ec2/fleet');
export const listEc2Jobs = () => api.get('/ec2/jobs');
export const getEc2Job = (id) => api.get(`/ec2/jobs/${id}`);
export const startProvision = (payload) => api.post('/ec2/provision', payload);
export const startDecommission = () => api.post('/ec2/decommission');

// Audit log
export const listAuditLog = (params) => api.get('/audit-log', { params });

// Full health (admin)
export const getFullHealth = () => api.get('/health/full');

// System (no auth) — bootstrap connectivity
export const getSystemStatus = () => api.get('/system/status');
export const connectSystem = (payload) => api.post('/system/connect', payload);
export const autoProvisionMongo = () => api.post('/system/auto-provision/mongo');
export const autoProvisionRedis = () => api.post('/system/auto-provision/redis');
export const configureS3 = (payload) => api.post('/system/s3/configure', payload);

export const getVerificationVendor = () => api.get('/verification-vendor');
export const setVerificationVendor = (vendor, settings) => api.put('/verification-vendor', { vendor, settings });

export default api;
