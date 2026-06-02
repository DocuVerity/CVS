import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

const LoginPage = () => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const { login } = useAuth();
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            setBusy(true);
            await login(username, password);
            const stored = localStorage.getItem('userInfo');
            const u = stored ? JSON.parse(stored) : null;
            if (!u) return navigate('/');
            const role = u.role?.toLowerCase();
            if (role === 'admin') navigate('/admin/dashboard');
            else if (role === 'auditor') navigate('/auditor/dashboard');
            else if (role === 'dealer') navigate('/dealer/dashboard');
            else navigate('/');
        } catch (err) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="min-h-screen relative bg-surface-base flex items-center justify-center px-4 overflow-hidden">
            {/* Decorative gradient blob */}
            <div
                className="absolute -top-32 -right-32 w-[420px] h-[420px] rounded-full blur-3xl opacity-30 pointer-events-none"
                style={{ background: 'radial-gradient(circle, #6366f1 0%, transparent 70%)' }}
            />
            <div
                className="absolute -bottom-32 -left-32 w-[380px] h-[380px] rounded-full blur-3xl opacity-20 pointer-events-none"
                style={{ background: 'radial-gradient(circle, #8b5cf6 0%, transparent 70%)' }}
            />

            <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                className="relative w-full max-w-md"
            >
                <div className="card p-8 shadow-lifted">
                    <div className="flex items-center gap-2.5 mb-6">
                        <div className="w-9 h-9 rounded-lg bg-brand-600 flex items-center justify-center text-white font-semibold">
                            CP
                        </div>
                        <div>
                            <div className="font-semibold tracking-tight text-ink-900">Claim Platform</div>
                            <div className="text-xs text-ink-500">Sign in to continue</div>
                        </div>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-xs font-medium text-ink-700 mb-1.5">Username</label>
                            <input
                                type="text"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                className="input"
                                autoFocus
                                required
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-ink-700 mb-1.5">Password</label>
                            <input
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="input"
                                required
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={busy}
                            className="btn btn-primary w-full"
                        >
                            {busy ? <Loader2 size={14} className="animate-spin" /> : null}
                            Sign in
                        </button>
                    </form>
                </div>

                <p className="text-center text-xs text-ink-400 mt-6">
                    Generic vehicle-dealer claim approval platform.
                </p>
            </motion.div>
        </div>
    );
};

export default LoginPage;
