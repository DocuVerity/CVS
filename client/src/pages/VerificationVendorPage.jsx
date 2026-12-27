import React, { useEffect, useState } from 'react';
import { getVerificationVendor, setVerificationVendor } from '../services/api';

export default function VerificationVendorPage() {
    const [config, setConfig] = useState(null);
    const [selected, setSelected] = useState('');
    const [settings, setSettings] = useState({});
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        getVerificationVendor().then(({ data }) => {
            setConfig(data.data);
            setSelected(data.data.activeVendor || data.data.vendors[0]?.id || '');
        }).catch(err => setError(err.response?.data?.message || 'Could not load verification settings.'));
    }, []);

    const provider = config?.vendors.find(v => v.id === selected);
    const active = config?.vendors.find(v => v.id === config.activeVendor);

    async function save(event) {
        event.preventDefault();
        setError('');
        setMessage('');
        setSaving(true);
        try {
            await setVerificationVendor(selected, settings);
            setSettings({});
            setConfig(current => ({ ...current, activeVendor: selected }));
            setMessage('Vendor settings saved.');
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save verification settings.');
        } finally {
            setSaving(false);
        }
    }

    return (
        <section className="max-w-xl space-y-4">
            <h1 className="text-2xl font-semibold">Verification vendor</h1>
            {error && <p role="alert" className="text-rose-700">{error}</p>}
            {message && <p role="status" className="text-emerald-700">{message}</p>}
            {config ? (
                <form onSubmit={save} className="card p-6 space-y-4">
                    <p>Current provider: {active?.label || 'Unconfigured'}</p>
                    <fieldset disabled={saving} className="space-y-4">
                        <label className="block">Provider
                            <select value={selected} onChange={e => {
                                setSelected(e.target.value);
                                setSettings({});
                                setMessage('');
                                setError('');
                            }} className="block w-full border rounded p-2">
                                {config.vendors.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
                            </select>
                        </label>
                        {provider?.description && <p className="text-sm text-slate-600">{provider.description}</p>}
                        {provider?.fields.map(field => (
                            <label key={field.key} className="block">{field.label}
                                <input type={field.type} autoComplete="off" required value={settings[field.key] || ''}
                                    onChange={e => setSettings({ ...settings, [field.key]: e.target.value })}
                                    className="block w-full border rounded p-2" />
                            </label>
                        ))}
                        <p className="text-sm text-slate-600">Saving replaces the active credentials for subsequent verification requests.</p>
                        <button type="submit" disabled={!provider} className="btn-primary">
                            {saving ? 'Saving…' : 'Save vendor settings'}
                        </button>
                    </fieldset>
                </form>
            ) : !error && <p>Loading verification settings…</p>}
        </section>
    );
}
