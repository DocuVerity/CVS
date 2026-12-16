import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BrandProvider } from './context/BrandContext';
import { Layout } from './components/Layout/Layout';
import { Toaster } from 'react-hot-toast';
import { io } from 'socket.io-client';

import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import DealersPage from './pages/DealersPage';
import AuditorsPage from './pages/AuditorsPage';
import SetupPage from './pages/SetupPage';
import VerificationVendorPage from './pages/VerificationVendorPage';
import EngineConfigPage from './pages/EngineConfigPage';
import RulesEditorPage from './pages/RulesEditorPage';
import RuleSchemaPage from './pages/RuleSchemaPage';
import DocumentGuidelinesPage from './pages/DocumentGuidelinesPage';
import VerificationRollupsPage from './pages/VerificationRollupsPage';
import ClaimEligibilitiesPage from './pages/ClaimEligibilitiesPage';
import Ec2FleetPage from './pages/Ec2FleetPage';
import SystemHealthPage from './pages/SystemHealthPage';
import UploadDataPage from './pages/UploadDataPage';
import DealerUploadDataPage from './pages/DealerUploadDataPage';
import FirstLotReviewPage from './pages/FirstLotReviewPage';
import FinalReviewPage from './pages/FinalReviewPage';
import AllReviewPage from './pages/AllReviewPage';
import Claims1stLotReviewPage from './pages/Claims1stLotReviewPage';
import ClaimsFinalReviewPage from './pages/ClaimsFinalReviewPage';
import ClaimsAllReviewPage from './pages/ClaimsAllReviewPage';
import RTO1stLotReviewPage from './pages/RTO1stLotReviewPage';
import RTOFinalReviewPage from './pages/RTOFinalReviewPage';
import RTOAllReviewPage from './pages/RTOAllReviewPage';
import QAPage from './pages/QAPage';
import ConnectionPage from './pages/ConnectionPage';
import UnderConstructionPage from './pages/UnderConstructionPage';
import { getSystemStatus } from './services/api';

function PrivateRoute({ children, requiredRole }) {
    const { user, loading } = useAuth();
    if (loading) return <div>Loading...</div>;
    if (requiredRole && user?.role !== requiredRole) return <Navigate to="/login" replace />;
    return user ? <Layout>{children}</Layout> : <Navigate to="/login" />;
}

function PrivatePage({ children }) {
    const { user, loading } = useAuth();
    if (loading) return <div>Loading...</div>;
    return user ? children : <Navigate to="/login" />;
}

function App() {
    const [systemReady, setSystemReady] = React.useState(null); // null = checking, true/false = known
    const [bypass, setBypass] = React.useState(false);

    const checkSystem = React.useCallback(async () => {
        try {
            const { data } = await getSystemStatus();
            setSystemReady(!data?.data?.needsConfiguration);
        } catch {
            setSystemReady(false);
        }
    }, []);

    React.useEffect(() => {
        checkSystem();
        const id = setInterval(checkSystem, 10000);
        return () => clearInterval(id);
    }, [checkSystem]);

    React.useEffect(() => {
        if (!systemReady) return;
        const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
        const SOCKET_URL = API_URL.replace('/api', '');
        const socket = io(SOCKET_URL);
        socket.on('connect', () => console.log('Socket connected'));
        return () => socket.disconnect();
    }, [systemReady]);

    if (systemReady === null) {
        return <div className="min-h-screen flex items-center justify-center text-ink-500 text-sm">Checking system…</div>;
    }
    if (systemReady === false && !bypass) {
        return <ConnectionPage embedded onComplete={() => { setBypass(true); checkSystem(); }} />;
    }

    return (
        <BrowserRouter>
            <AuthProvider>
                <BrandProvider>
                    <Routes>
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/" element={<Navigate to="/admin/dashboard" replace />} />

                        {/* Admin */}
                        <Route path="/admin/dashboard" element={<PrivateRoute><DashboardPage /></PrivateRoute>} />
                        <Route path="/admin/setup" element={<PrivateRoute><SetupPage /></PrivateRoute>} />
                        <Route path="/admin/verification-vendor" element={<PrivateRoute requiredRole="admin"><VerificationVendorPage /></PrivateRoute>} />
                        <Route path="/admin/engine" element={<PrivateRoute><EngineConfigPage /></PrivateRoute>} />
                        <Route path="/admin/fleet" element={<PrivateRoute><Ec2FleetPage /></PrivateRoute>} />
                        <Route path="/admin/rules" element={<PrivateRoute><RulesEditorPage /></PrivateRoute>} />
                        <Route path="/admin/rule-schema" element={<PrivateRoute><RuleSchemaPage /></PrivateRoute>} />
                        <Route path="/admin/document-guidelines" element={<PrivateRoute><DocumentGuidelinesPage /></PrivateRoute>} />
                        <Route path="/admin/verification-rollups" element={<PrivateRoute><VerificationRollupsPage /></PrivateRoute>} />
                        <Route path="/admin/claim-eligibilities" element={<PrivateRoute><ClaimEligibilitiesPage /></PrivateRoute>} />
                        <Route path="/admin/auditors" element={<PrivateRoute><AuditorsPage /></PrivateRoute>} />
                        <Route path="/admin/dealers" element={<PrivateRoute><DealersPage /></PrivateRoute>} />
                        <Route path="/admin/upload-data" element={<PrivateRoute><UploadDataPage /></PrivateRoute>} />
                        <Route path="/admin/1st-lot-review" element={<PrivateRoute><FirstLotReviewPage /></PrivateRoute>} />
                        <Route path="/admin/final-review" element={<PrivateRoute><FinalReviewPage /></PrivateRoute>} />
                        <Route path="/admin/all-review" element={<PrivateRoute><AllReviewPage /></PrivateRoute>} />
                        <Route path="/admin/claims/1st-lot-review" element={<PrivateRoute><Claims1stLotReviewPage /></PrivateRoute>} />
                        <Route path="/admin/claims/final-review" element={<PrivateRoute><ClaimsFinalReviewPage /></PrivateRoute>} />
                        <Route path="/admin/claims/all-review" element={<PrivateRoute><ClaimsAllReviewPage /></PrivateRoute>} />
                        <Route path="/admin/rto/1st-lot-review" element={<PrivateRoute><RTO1stLotReviewPage /></PrivateRoute>} />
                        <Route path="/admin/rto/final-review" element={<PrivateRoute><RTOFinalReviewPage /></PrivateRoute>} />
                        <Route path="/admin/rto/all-review" element={<PrivateRoute><RTOAllReviewPage /></PrivateRoute>} />
                        <Route path="/admin/qa" element={<PrivateRoute><QAPage /></PrivateRoute>} />
                        <Route path="/admin/health" element={<PrivateRoute><SystemHealthPage /></PrivateRoute>} />
                        <Route path="/admin/connection" element={<PrivateRoute><ConnectionPage /></PrivateRoute>} />
                        <Route path="/admin/marketing" element={<PrivateRoute><UnderConstructionPage title="Marketing" /></PrivateRoute>} />
                        <Route path="/admin/reconciliation" element={<PrivateRoute><UnderConstructionPage title="Reconciliation" /></PrivateRoute>} />

                        {/* Auditor — Phase 1 will introduce 3 generic review pages parameterized by lot/stage */}
                        <Route path="/auditor/dashboard" element={<PrivatePage><DashboardPage /></PrivatePage>} />
                        <Route path="/auditor/1st-lot" element={<PrivatePage><FirstLotReviewPage /></PrivatePage>} />
                        <Route path="/auditor/final" element={<PrivatePage><FinalReviewPage /></PrivatePage>} />
                        <Route path="/auditor/all" element={<PrivatePage><AllReviewPage /></PrivatePage>} />
                        <Route path="/auditor/claims/1st-lot" element={<PrivatePage><Claims1stLotReviewPage /></PrivatePage>} />
                        <Route path="/auditor/claims/final" element={<PrivatePage><ClaimsFinalReviewPage /></PrivatePage>} />
                        <Route path="/auditor/claims/all" element={<PrivatePage><ClaimsAllReviewPage /></PrivatePage>} />
                        <Route path="/auditor/rto/1st-lot" element={<PrivatePage><RTO1stLotReviewPage /></PrivatePage>} />
                        <Route path="/auditor/rto/final" element={<PrivatePage><RTOFinalReviewPage /></PrivatePage>} />
                        <Route path="/auditor/rto/all" element={<PrivatePage><RTOAllReviewPage /></PrivatePage>} />
                        <Route path="/auditor/qa" element={<PrivatePage><QAPage /></PrivatePage>} />

                        {/* Dealer — Phase 1 will introduce a generic upload page */}
                        <Route path="/dealer/dashboard" element={<PrivatePage><DashboardPage /></PrivatePage>} />
                        <Route path="/dealer/upload-data" element={<PrivatePage><DealerUploadDataPage /></PrivatePage>} />

                        <Route path="*" element={<Navigate to="/login" replace />} />
                    </Routes>
                </BrandProvider>
                <Toaster position="top-right" />
            </AuthProvider>
        </BrowserRouter>
    );
}

export default App;
