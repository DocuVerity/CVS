const VendorConfig = require('../models/VerificationVendorConfig');
const { encrypt, decrypt } = require('./secretStore');
const springScan = require('./verification/springScan');
const idfy = require('./verification/idfy');

class InvalidVendorSettings extends Error {}

function createVerificationService({ providers = [springScan, idfy], store = VendorConfig } = {}) {
    const registry = new Map(providers.map(provider => [provider.id, provider]));
    const active = { _id: 'active' };

    // Existing deployments may use their environment key until an admin first saves a provider.
    function legacySettings() {
        if (!process.env.SPRING_VERIFY_API_KEY) return null;
        return { vendor: springScan.id, settings: { apiKey: process.env.SPRING_VERIFY_API_KEY } };
    }

    async function getConfiguration() {
        const saved = await store.findOne(active).select('vendor').lean();
        return {
            activeVendor: saved?.vendor ?? legacySettings()?.vendor ?? null,
            vendors: providers.map(({ id, label, fields, description }) => ({ id, label, fields, description }))
        };
    }

    async function configure(id, settings) {
        const provider = registry.get(id);
        if (!provider || !settings || typeof settings !== 'object' || Array.isArray(settings)) {
            throw new InvalidVendorSettings('Select a supported vendor and enter its required settings.');
        }
        const values = {};
        for (const { key, label } of provider.fields) {
            const value = settings[key];
            if (typeof value !== 'string' || !value.trim()) {
                throw new InvalidVendorSettings(label + ' is required.');
            }
            values[key] = value.trim();
        }
        if (Object.keys(settings).length !== provider.fields.length) {
            throw new InvalidVendorSettings('Unexpected vendor settings.');
        }
        // A single update replaces the complete active credential set, including on switch-back.
        await store.updateOne(active, { $set: {
            vendor: id, encryptedSettings: encrypt(JSON.stringify(values))
        } }, { upsert: true, runValidators: true });
    }

    async function activeIdfyAccount() {
        const saved = await store.findOne({ ...active, vendor: 'idfy' }).select('+encryptedSettings').lean();
        return saved ? idfy.accountRef(JSON.parse(decrypt(saved.encryptedSettings)).accountId) : null;
    }

    async function verify(check, input, context = {}) {
        try {
            const saved = await store.findOne(active).select('+encryptedSettings').lean();
            const config = saved
                ? { vendor: saved.vendor, settings: JSON.parse(decrypt(saved.encryptedSettings)) }
                : legacySettings();
            if (!config) return { outcome: 'unavailable', reason: 'unconfigured' };
            const provider = registry.get(config.vendor);
            if (!provider) return { outcome: 'unsupported' };
            if (context.resumeAccount && (config.vendor !== 'idfy' || idfy.accountRef(config.settings.accountId) !== context.resumeAccount)) {
                return { outcome: 'pending', reason: 'vendor_changed' };
            }
            const result = await provider.verify(check, input, config.settings, context);
            if (provider.id === 'idfy' && ['matched', 'mismatch'].includes(result.outcome)) {
                // The admin can switch accounts or vendors during a result fetch.
                if (await activeIdfyAccount() !== idfy.accountRef(config.settings.accountId)) return { outcome: 'pending' };
            }
            return result;
        } catch {
            return { outcome: 'unavailable', reason: 'verification_service_error' };
        }
    }

    return { getConfiguration, configure, verify, activeIdfyAccount };
}

module.exports = { ...createVerificationService(), createVerificationService, InvalidVendorSettings };
