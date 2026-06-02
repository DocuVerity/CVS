/**
 * PlatformTaxonomy — singleton document holding all customer-defined vocabulary.
 *
 * This is the file that REPLACES hardcoded brand strings. lot_action_map is the
 * crucial piece: it lets the customer say "in our world, missing-doc on the 1st
 * lot is HOLD but on the final lot is REJECT" without changing any code.
 */
const mongoose = require('mongoose');

const PlatformTaxonomySchema = new mongoose.Schema(
    {
        singletonKey: { type: String, default: 'taxonomy', unique: true },

        // e.g. ['first', 'final']
        lotTypes: { type: [String], default: ['first', 'final'] },

        // What action to take when no rule matches. e.g. { first: 'hold', final: 'reject' }
        lotActionMap: {
            type: Map,
            of: String,
            default: () => new Map([['first', 'hold'], ['final', 'reject']])
        },

        // e.g. ['retail', 'loyalty', 'corporate', 'exchange']
        claimTypes: { type: [String], default: ['retail', 'loyalty', 'corporate', 'exchange'] },

        // e.g. ['retail', 'fleet', 'leasing']
        channelTypes: { type: [String], default: ['retail'] },

        // e.g. ['individual', 'professional', 'msme', 'corporate']
        // Customers can rename freely.
        customerSegments: { type: [String], default: ['individual'] },

        // Free-form key/value scratchpad for whatever else the customer wants
        // generic without a code change.
        custom: { type: Map, of: mongoose.Schema.Types.Mixed, default: undefined },

        updatedBy: { type: String, default: null }
    },
    { timestamps: true, collection: 'platform_taxonomy' }
);

PlatformTaxonomySchema.statics.getOrCreate = async function () {
    let doc = await this.findOne({ singletonKey: 'taxonomy' });
    if (!doc) doc = await this.create({ singletonKey: 'taxonomy' });
    return doc;
};

module.exports = mongoose.model('PlatformTaxonomy', PlatformTaxonomySchema);
