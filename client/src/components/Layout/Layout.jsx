import React from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
    LayoutDashboard, Users, LogOut, Menu, X, ClipboardCheck, FileText,
    ChevronDown, ChevronRight, Upload, Settings, Bell, Cpu, Server,
    ListChecks, Activity, Shield, Search, Plug
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const NAV_GROUPS = [
    {
        label: null,
        items: [
            { path: '/admin/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
        ]
    },
    {
        label: 'Configuration',
        items: [
            { path: '/admin/setup',      icon: Settings,   label: 'Setup' },
            { path: '/admin/connection', icon: Plug,       label: 'Database Connection' },
            { path: '/admin/verification-vendor', icon: Shield, label: 'Verification Vendor' },
            { path: '/admin/engine',     icon: Cpu,        label: 'AI Model' },
            { path: '/admin/fleet',      icon: Server,     label: 'Servers' },
            { path: '/admin/rules',      icon: ListChecks, label: 'Approval Rules' },
            { path: '/admin/rule-schema', icon: FileText,  label: 'Rule Structure' },
            { path: '/admin/document-guidelines', icon: FileText, label: 'Documents to Check' },
            { path: '/admin/verification-rollups', icon: FileText, label: 'Verification Checks' },
            { path: '/admin/claim-eligibilities', icon: FileText, label: 'Claim Approvals' },
        ]
    },
    {
        label: 'People',
        items: [
            { path: '/admin/auditors', icon: Shield, label: 'Auditors' },
            { path: '/admin/dealers',  icon: Users,  label: 'Dealers' },
        ]
    },
    {
        label: 'Operations',
        items: [
            { path: '/admin/upload-data', icon: Upload, label: 'Upload Data' },
            {
                label: 'Document Verification',
                icon: ClipboardCheck,
                children: [
                    { path: '/admin/1st-lot-review', label: '1st Lot Review' },
                    { path: '/admin/final-review',   label: 'Final Review' },
                    { path: '/admin/all-review',     label: 'All Review' },
                ]
            },
            {
                label: 'Claims',
                icon: FileText,
                children: [
                    { path: '/admin/claims/1st-lot-review', label: '1st Lot Review' },
                    { path: '/admin/claims/final-review',   label: 'Final Review' },
                    { path: '/admin/claims/all-review',     label: 'All Review' },
                ]
            },
            {
                label: 'RTO',
                icon: ClipboardCheck,
                children: [
                    { path: '/admin/rto/1st-lot-review', label: '1st Lot Review' },
                    { path: '/admin/rto/final-review',   label: 'Final Review' },
                    { path: '/admin/rto/all-review',     label: 'All Review' },
                ]
            },
        ]
    },
    {
        label: 'Diagnostics',
        items: [
            { path: '/admin/qa',     icon: ClipboardCheck, label: 'Rule Testing' },
            { path: '/admin/health', icon: Activity,       label: 'System Health' },
        ]
    },
];

const NavItem = ({ item, expanded, toggle }) => {
    const location = useLocation();

    if (item.children) {
        const open = !!expanded[item.label];
        const hasActive = item.children.some((c) => location.pathname.startsWith(c.path));
        return (
            <div className="space-y-0.5">
                <button
                    onClick={() => toggle(item.label)}
                    className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors
                        ${hasActive ? 'text-white' : 'text-sidebar-muted hover:text-white hover:bg-sidebar-accent'}`}
                >
                    <span className="flex items-center gap-2.5">
                        {item.icon && <item.icon size={16} strokeWidth={2} />} {item.label}
                    </span>
                    {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                <AnimatePresence initial={false}>
                    {open && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                            className="overflow-hidden"
                        >
                            <div className="ml-7 pl-3 border-l border-sidebar-border space-y-0.5 py-1">
                                {item.children.map((c) => (
                                    <NavLink
                                        key={c.path}
                                        to={c.path}
                                        className={({ isActive }) =>
                                            `block px-2.5 py-1.5 text-[13px] rounded-md transition-colors
                                            ${isActive ? 'text-white bg-sidebar-accent' : 'text-sidebar-muted hover:text-white'}`
                                        }
                                    >
                                        {c.label}
                                    </NavLink>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        );
    }

    return (
        <NavLink
            to={item.path}
            className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors
                ${isActive
                    ? 'bg-sidebar-accent text-white shadow-soft'
                    : 'text-sidebar-muted hover:text-white hover:bg-sidebar-accent/60'}`
            }
        >
            <item.icon size={16} strokeWidth={2} />
            {item.label}
        </NavLink>
    );
};

const Sidebar = ({ open, setOpen }) => {
    const { logout, user } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [expanded, setExpanded] = React.useState({});

    React.useEffect(() => {
        const next = {};
        NAV_GROUPS.forEach((g) => g.items.forEach((it) => {
            if (it.children?.some((c) => location.pathname.startsWith(c.path.replace(/\/[^/]+$/, '')))) {
                next[it.label] = true;
            }
        }));
        setExpanded(next);
    }, [location.pathname]);

    const toggle = (label) => setExpanded((p) => ({ ...p, [label]: !p[label] }));

    return (
        <>
            <AnimatePresence>
                {open && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setOpen(false)}
                        className="fixed inset-0 bg-black/40 z-50 md:hidden"
                    />
                )}
            </AnimatePresence>

            <aside
                className={`fixed left-0 top-0 h-full w-64 bg-sidebar-bg text-sidebar-fg z-[60]
                            border-r border-sidebar-border flex flex-col
                            transition-transform duration-300
                            ${open ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}
            >
                <div className="px-5 pt-5 pb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-md bg-brand-600 flex items-center justify-center text-white font-semibold text-sm">
                            CP
                        </div>
                        <span className="font-semibold text-[15px] tracking-tight">Claim Platform</span>
                    </div>
                    <button onClick={() => setOpen(false)} className="md:hidden text-sidebar-muted">
                        <X size={18} />
                    </button>
                </div>

                <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-5">
                    {NAV_GROUPS.map((group, gi) => (
                        <div key={gi}>
                            {group.label && (
                                <div className="px-3 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted/70">
                                    {group.label}
                                </div>
                            )}
                            <div className="space-y-0.5">
                                {group.items.map((it) => (
                                    <NavItem key={it.label} item={it} expanded={expanded} toggle={toggle} />
                                ))}
                            </div>
                        </div>
                    ))}
                </nav>

                <div className="px-3 py-3 border-t border-sidebar-border">
                    <div className="flex items-center gap-2.5 px-2 py-2">
                        <div className="w-7 h-7 rounded-full bg-brand-500/20 text-brand-300 flex items-center justify-center text-xs font-medium">
                            {(user?.username || '?').slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate">{user?.username || 'Guest'}</div>
                            <div className="text-[11px] text-sidebar-muted capitalize">{user?.role || '—'}</div>
                        </div>
                        <button
                            onClick={() => { logout(); navigate('/login'); }}
                            className="text-sidebar-muted hover:text-white p-1.5 rounded transition-colors"
                            title="Logout"
                        >
                            <LogOut size={15} />
                        </button>
                    </div>
                </div>
            </aside>
        </>
    );
};

export const Layout = ({ children }) => {
    const [open, setOpen] = React.useState(false);
    return (
        <div className="min-h-screen bg-surface-base">
            <Sidebar open={open} setOpen={setOpen} />
            <div className="md:pl-64 flex flex-col min-h-screen">
                <header className="sticky top-0 z-40 bg-white/80 backdrop-blur border-b border-surface-border">
                    <div className="flex items-center px-4 md:px-6 h-14">
                        <button
                            onClick={() => setOpen(true)}
                            className="md:hidden text-ink-700 mr-3"
                        >
                            <Menu size={20} />
                        </button>
                        <div className="hidden md:flex items-center gap-2 text-ink-400 max-w-md flex-1">
                            <Search size={15} />
                            <input
                                type="text"
                                placeholder="Search… (coming soon)"
                                className="bg-transparent border-0 focus:outline-none focus:ring-0 placeholder:text-ink-400 text-sm w-full disabled:cursor-not-allowed"
                                disabled
                            />
                        </div>
                        <div className="ml-auto flex items-center gap-2">
                            <button className="p-2 rounded-md text-ink-500 hover:bg-surface-muted hover:text-ink-700 transition-colors">
                                <Bell size={16} />
                            </button>
                        </div>
                    </div>
                </header>

                <main className="flex-1 px-4 md:px-8 py-6 md:py-8 animate-fade-in">
                    {children}
                </main>
            </div>
        </div>
    );
};

export default Layout;
