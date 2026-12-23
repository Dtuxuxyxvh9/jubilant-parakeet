'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry } = require('../core/duration');
const { extractId } = require('../features/resolve');
const { guildLabel } = require('../features/premium');
const { actorOf, isInteraction, say } = require('../handlers/guards');
const { command } = require('./_shared');

async function runRedeem(source, args = []) {
    const actor = actorOf(source);
    const rawCode = isInteraction(source) ? source.options.getString('code', true) : args[0];
    if (!rawCode) {
        return say(source, 'Provide a Premium redeem code. Example: `redeem AUR-1A2B-3C4D-5E6F`.', { emoji: emojis.warn });
    }

    let guildId = source.guild?.id || null;
    const rawGuild = isInteraction(source) ? source.options.getString('guild_id') : args[1];
    if (rawGuild && !['here', 'this'].includes(rawGuild.toLowerCase())) {
        const parsed = extractId(rawGuild);
        if (!parsed) return say(source, 'Provide a valid Server ID or omit it for this server.', { emoji: emojis.warn });
        guildId = parsed;
    }

    const res = await stores.redeemPremiumCode(rawCode, { userId: actor.id, guildId });
    if (!res.ok) {
        const msg = res.reason === 'already_used'
            ? 'That Premium code has already been redeemed.'
            : res.reason === 'guild_required'
                ? 'This server code must be redeemed inside a server (or pass a Server ID).'
                : 'Invalid Premium redeem code.';
        return say(source, msg, { emoji: emojis.cross });
    }

    if (res.target === 'guild') {
        return say(
            source,
            `Code redeemed! Activated **Server Premium** for ${guildLabel(source.client, res.record.guildId)} (${formatExpiry(res.record.expiresAt)}).`,
            { emoji: emojis.verified || emojis.check },
        );
    }

    return say(
        source,
        `Code redeemed! Activated **User Premium** (${res.record.serverQuota} server slot${res.record.serverQuota > 1 ? 's' : ''}) — ${formatExpiry(res.record.expiresAt)}. Use \`claim\` inside a server to boost it!`,
        { emoji: emojis.verified || emojis.check },
    );
}

module.exports = {
    category: 'premium',
    aliases: ['redeemcode'],
    data: command('redeem', 'Redeem a Premium code for your account or a server')
        .addStringOption((opt) => opt.setName('code').setDescription('Premium key (e.g. AUR-XXXX-XXXX-XXXX)').setRequired(true))
        .addStringOption((opt) => opt.setName('guild_id').setDescription('Optional target Server ID for server keys').setRequired(false)),
    execute(interaction) {
        return runRedeem(interaction);
    },
    executePrefix(message, args) {
        return runRedeem(message, args);
    },
};
