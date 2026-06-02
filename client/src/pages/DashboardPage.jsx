import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
    Activity, CheckCircle, Clock, Box, FileText, RefreshCcw, AlertTriangle
} from 'lucide-react';
import {
    BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
    PieChart, Pie, Cell, Legend, CartesianGrid
} from 'recharts';
import { getAnalytics } from '../services/api';

const PIE_COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#0ea5e9'];

const StatCard = ({ title, value, icon: Icon, accent }) => (
    <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white p-5 rounded-lg border border-slate-200"
    >
        <div className="flex items-center justify-between">
            <div className={`p-2 rounded-lg ${accent}`}>
                <Icon size={18} strokeWidth={2} />
            </div>
            <div className="text-2xl font-semibold text-slate-900">{value}</div>
        </div>
        <div className="mt-3 text-sm text-slate-500">{title}</div>
    </motion.div>
);

const ChartCard = ({ title, children, empty }) => (
    <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h3 className="text-sm font-medium text-slate-700 mb-4">{title}</h3>
        {empty ? (
            <div className="h-[260px] flex items-center justify-center text-slate-400 text-sm">
                No data yet
            </div>
        ) : (
            <div className="h-[260px]">{children}</div>
        )}
    </div>
);

const DashboardPage = () => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const load = async () => {
        try {
            setLoading(true);
            setError(null);
            const { data: payload } = await getAnalytics({});
            if (payload?.success) {
                setData(payload.data);
            } else {
                setError('Analytics endpoint returned an unexpected payload.');
            }
        } catch (e) {
            setError(e.response?.data?.message || e.message || 'Failed to load analytics');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const docStats = data?.documentStats || [];
    const modelData = data?.modelWiseData || [];
    const retailPie = data?.retailPieData || [];
    const loyaltyPie = data?.loyaltyPieData || [];
    const corporatePie = data?.corporatePieData || [];
    const exchangePie = data?.exchangePieData || [];

    const statusCount = (s) => docStats.find((d) => d.status === s)?.count || 0;
    const totalRecords = docStats.reduce((acc, d) => acc + d.count, 0);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
                    <p className="text-sm text-slate-500 mt-1">Live counts from your sales records.</p>
                </div>
                <button
                    onClick={load}
                    className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded text-sm hover:bg-slate-50"
                >
                    <RefreshCcw size={14} /> Refresh
                </button>
            </div>

            {error && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded p-3 flex items-center gap-2">
                    <AlertTriangle size={16} /> {error}
                </div>
            )}

            {/* Stat row */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                <StatCard title="Total Records" value={loading ? '…' : totalRecords} icon={FileText}
                    accent="bg-slate-100 text-slate-700" />
                <StatCard title="Final Processing Done" value={loading ? '…' : statusCount('Final Processing Done')}
                    icon={CheckCircle} accent="bg-emerald-100 text-emerald-700" />
                <StatCard title="Processed 1st Lot" value={loading ? '…' : statusCount('Processed 1st Lot')}
                    icon={Box} accent="bg-sky-100 text-sky-700" />
                <StatCard title="Under 1st Lot Review" value={loading ? '…' : statusCount('Under 1st Lot Review')}
                    icon={Activity} accent="bg-amber-100 text-amber-700" />
                <StatCard title="Pending for Submission" value={loading ? '…' : statusCount('Pending for Submission')}
                    icon={Clock} accent="bg-violet-100 text-violet-700" />
                <StatCard title="Time Barred" value={loading ? '…' : statusCount('Time Barred')}
                    icon={AlertTriangle} accent="bg-rose-100 text-rose-700" />
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <ChartCard title="Records by status" empty={!loading && docStats.length === 0}>
                    <ResponsiveContainer>
                        <BarChart data={docStats}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#64748b' }}
                                interval={0} angle={-15} textAnchor="end" height={70} />
                            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                            <Tooltip />
                            <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                        </BarChart>
                    </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="Records by model (top 10)" empty={!loading && modelData.length === 0}>
                    <ResponsiveContainer>
                        <BarChart data={(modelData || []).slice(0, 10)}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="_id" tick={{ fontSize: 11, fill: '#64748b' }}
                                interval={0} angle={-15} textAnchor="end" height={70} />
                            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 12 }} />
                            <Bar dataKey="retail" stackId="a" fill="#6366f1" />
                            <Bar dataKey="loyalty" stackId="a" fill="#10b981" />
                            <Bar dataKey="corporate" stackId="a" fill="#f59e0b" />
                            <Bar dataKey="exchange" stackId="a" fill="#ef4444" />
                        </BarChart>
                    </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="Retail claim status" empty={!loading && retailPie.length === 0}>
                    <ResponsiveContainer>
                        <PieChart>
                            <Pie data={retailPie} dataKey="count" nameKey="_id" outerRadius={90} label>
                                {retailPie.map((_, i) => (
                                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                                ))}
                            </Pie>
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 12 }} />
                        </PieChart>
                    </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="Loyalty claim status" empty={!loading && loyaltyPie.length === 0}>
                    <ResponsiveContainer>
                        <PieChart>
                            <Pie data={loyaltyPie} dataKey="count" nameKey="_id" outerRadius={90} label>
                                {loyaltyPie.map((_, i) => (
                                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                                ))}
                            </Pie>
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 12 }} />
                        </PieChart>
                    </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="Corporate claim status" empty={!loading && corporatePie.length === 0}>
                    <ResponsiveContainer>
                        <PieChart>
                            <Pie data={corporatePie} dataKey="count" nameKey="_id" outerRadius={90} label>
                                {corporatePie.map((_, i) => (
                                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                                ))}
                            </Pie>
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 12 }} />
                        </PieChart>
                    </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="Exchange claim status" empty={!loading && exchangePie.length === 0}>
                    <ResponsiveContainer>
                        <PieChart>
                            <Pie data={exchangePie} dataKey="count" nameKey="_id" outerRadius={90} label>
                                {exchangePie.map((_, i) => (
                                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                                ))}
                            </Pie>
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 12 }} />
                        </PieChart>
                    </ResponsiveContainer>
                </ChartCard>
            </div>
        </div>
    );
};

export default DashboardPage;
