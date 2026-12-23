'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry } = require('../core/duration');
const { extractId } = require('../features/resolve');
const { guildLabel } = require('../features/premium');
const { actorOf, isInteraction, say } = require('../handlers/guards');
const { command } = require('./_shared');

async function runClaim(source, ctx, args = []) {
    const actor = actorOf(source);
    let action = 'claim';
    let targetRaw = null;

    if (isInteraction(source)) {
        action = source.options.getString('action') || 'claim';
        targetRaw = source.options.getString('guild_id');
    } else {
        const isUnclaimAlias = ctx?.invoked === 'unclaim';
        if (isUnclaimAlias) {
            action = 'unclaim';
            targetRaw = args[0];
        } else if (['remove', 'unclaim', 'release', 'del'].includes(args[0]?.toLowerCase())) {
            action = 'unclaim';
            targetRaw = args[1];
        } else {
            targetRaw = args[0];
        }
    }

    let guildId = source.guild?.id || null;
    if (targetRaw && !['here', 'this', 'current'].includes(targetRaw.toLowerCase())) {
        const id = extractId(targetRaw);
        if (!id) return say(source, 'Provide a valid Server ID or run inside the target server.', { emoji: emojis.warn });
        guildId = id;
    }
    if (!guildId) return say(source, 'Specify a Server ID or run this inside a server.', { emoji: emojis.warn });

    if (action === 'unclaim') {
        const res = await stores.unclaimGuildPremium(actor.id, guildId);
        if (!res.ok) {
            const msg = res.reason === 'no_user_premium'
                ? 'You do not have an active User Premium plan.'
                : `You have not claimed ${guildLabel(source.client, guildId)}.`;
            return say(source, msg, { emoji: emojis.warn });
        }
        return say(source, `Released your Premium slot from ${guildLabel(source.client, guildId)}.`, { emoji: emojis.check });
    }

    const res = await stores.claimGuildPremium(actor.id, guildId);
    if (!res.ok) {
        let msg;
        if (res.reason === 'no_user_premium') msg = 'You need active **User Premium** to claim a server. Redeem a code or ask a Bot Owner.';
        else if (res.reason === 'already_claimed') msg = `You already claimed ${guildLabel(source.client, guildId)}.`;
        else if (res.reason === 'guild_already_claimed') msg = `${guildLabel(source.client, guildId)} already has active Premium.`;
        else msg = `All \`${res.quota}\` of your server slots are currently in use. Unclaim a server first using \`claim remove <serverId>\`.`;
        return say(source, msg, { emoji: emojis.warn });
    }

    return say(
        source,
        `Claimed **Server Premium** for ${guildLabel(source.client, guildId)} (${formatExpiry(res.guild.expiresAt)})! Slots used: \`${res.user.claimedGuilds.length}/${res.user.serverQuota}\`.`,
        { emoji: emojis.claim || emojis.check },
    );
}

module.exports = {
    category: 'premium',
    aliases: ['claimpremium', 'unclaim'],
    data: command('claim', 'Claim or unclaim a server using your User Premium slot')
        .addStringOption((opt) => opt
            .setName('action')
            .setDescription('Claim or unclaim this server')
            .addChoices({ name: 'Claim Server', value: 'claim' }, { name: 'Unclaim Server', value: 'unclaim' })
            .setRequired(false))
        .addStringOption((opt) => opt.setName('guild_id').setDescription('Optional Server ID (defaults to current server)').setRequired(false)),
    execute(interaction, ctx) {
        return runClaim(interaction, ctx);
    },
    executePrefix(message, args, ctx) {
        return runClaim(message, ctx, args);
    },
};
