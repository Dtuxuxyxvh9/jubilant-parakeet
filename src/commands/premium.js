'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry } = require('../core/duration');
const { actorOf, respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function runPremium(source, { prefix }) {
    const actor = actorOf(source);
    const userPrem = stores.getUserPremium(actor.id);
    const guildPrem = stores.getGuildPremium(source.guild?.id);

    const c = views.container();
    c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.vip, 'Premium Status')}`));
    c.addSeparatorComponents(views.separator());

    const userText = userPrem
        ? `${views.withEmoji(emojis.check, `**Your Account:** Active (${formatExpiry(userPrem.expiresAt)})`)}\n`
          + `${views.withEmoji(emojis.dot, `Server Slots Used: \`${userPrem.claimedGuilds?.length || 0}/${userPrem.serverQuota || 1}\``)}`
        : views.withEmoji(emojis.cross, '**Your Account:** Not active');

    const guildText = guildPrem
        ? `${views.withEmoji(emojis.check, `**This Server:** Active (${formatExpiry(guildPrem.expiresAt)})`)}\n`
          + `${views.withEmoji(emojis.dot, guildPrem.claimedBy ? `Claimed by <@${guildPrem.claimedBy}>` : 'Granted directly by Bot Owner')}`
        : views.withEmoji(emojis.info, '**This Server:** Standard (not boosted with Premium)');

    c.addTextDisplayComponents(views.text(`${userText}\n\n${guildText}`));
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(
        `**${views.withEmoji(emojis.wickarrow, 'Quick Commands')}**\n`
        + `\`${prefix}redeem <code>\` — Redeem a premium code\n`
        + `\`${prefix}claim\` — Activate your User Premium slot on this server\n`
        + `\`${prefix}premiuminfo\` — View full perks & claimed servers\n`
        + `\`${prefix}botprofile\` — Customize server bot avatar, banner, bio & nickname`,
    ));

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'premium',
    aliases: ['prem', 'premiumstatus'],
    data: command('premium', 'Check your account and server Premium status'),
    execute(interaction, ctx) {
        return runPremium(interaction, ctx);
    },
    executePrefix(message, _args, ctx) {
        return runPremium(message, ctx);
    },
};
