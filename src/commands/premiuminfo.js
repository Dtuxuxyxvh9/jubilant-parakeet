'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry } = require('../core/duration');
const { isOwner } = require('../core/permissions');
const { guildLabel } = require('../features/premium');
const { resolveUser } = require('../features/resolve');
const { actorOf, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runPremiumInfo(source, args = []) {
    const actor = actorOf(source);
    const target = await resolveUser(source, args, 'user', { allowSelf: true, allowReply: false });
    if (target.id !== actor.id && !isOwner(actor.id, source.client)) {
        return say(source, 'You can inspect your own details or ask a Bot Owner to inspect another user.', { emoji: emojis.warn });
    }

    const userPrem = stores.getUserPremium(target.id);
    const guildPrem = stores.getGuildPremium(source.guild?.id);

    const c = views.container();
    c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.premium, 'Premium Perks & Details')}`));
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(
        `**${views.withEmoji(emojis.verified, 'What Premium Unlocks')}**\n`
        + `${views.withEmoji(emojis.premiumBranding, '**Server Bot Profile (`botprofile`):** Customize bot avatar, banner, bio & nickname per server')}\n`
        + `${views.withEmoji(emojis.claim, '**Server Claim Quota (`claim`):** Apply your User Premium onto your favorite servers')}\n`
        + `${views.withEmoji(emojis.add, '**Redeemable Keys (`redeem`):** Activate codes for yourself or a server')}`,
    ));
    c.addSeparatorComponents(views.separator());

    if (userPrem) {
        const claimed = (userPrem.claimedGuilds || []).map((gid) => guildLabel(source.client, gid)).join(', ') || 'None';
        c.addTextDisplayComponents(views.text(
            `**${views.withEmoji(emojis.premiumUser, `User Plan (<@${target.id}>)`)}**\n`
            + `${views.withEmoji(emojis.timer, `**Expires:** ${formatExpiry(userPrem.expiresAt)}`)}\n`
            + `${views.withEmoji(emojis.counter, `**Server Slots:** \`${userPrem.claimedGuilds?.length || 0}/${userPrem.serverQuota || 1}\``)}\n`
            + `> **Claimed Servers:** ${claimed}`,
        ));
    } else {
        c.addTextDisplayComponents(views.text(views.withEmoji(emojis.info, `<@${target.id}> does not have active User Premium.`)));
    }

    if (guildPrem) {
        c.addSeparatorComponents(views.separator());
        c.addTextDisplayComponents(views.text(
            `**${views.withEmoji(emojis.premiumServer, `This Server (${source.guild.name})`)}**\n`
            + `${views.withEmoji(emojis.timer, `**Expires:** ${formatExpiry(guildPrem.expiresAt)}`)}\n`
            + `> ${guildPrem.claimedBy ? `**Claimed By:** <@${guildPrem.claimedBy}>` : `**Granted By:** ${guildPrem.addedBy ? `<@${guildPrem.addedBy}>` : 'Bot Owner'}`}`,
        ));
    }

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'premium',
    aliases: ['pinfo', 'perks'],
    data: command('premiuminfo', 'View Premium perks and subscription details')
        .addUserOption((opt) => opt.setName('user').setDescription('User to inspect (owner only for others)').setRequired(false)),
    execute(interaction) {
        return runPremiumInfo(interaction);
    },
    executePrefix(message, args) {
        return runPremiumInfo(message, args);
    },
};
