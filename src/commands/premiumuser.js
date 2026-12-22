'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry } = require('../core/duration');
const { isOwner } = require('../core/permissions');
const { safeUrl, escapeMarkdown, truncate } = require('../core/format');
const { guildLabel } = require('../features/premium');
const { resolveUser } = require('../features/resolve');
const { actorOf, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runPremiumUser(source, args = []) {
    const actor = actorOf(source);
    const target = await resolveUser(source, args, 'user', { allowSelf: true, allowReply: true });
    if (target.id !== actor.id && !isOwner(actor.id, source.client)) {
        return say(source, 'Only Bot Owners can look up another user\'s Premium plan.', { emoji: emojis.warn });
    }

    const plan = stores.getUserPremium(target.id);
    if (!plan) {
        return say(source, `<@${target.id}> does not have active User Premium.`, { emoji: emojis.info });
    }

    const claimed = (plan.claimedGuilds || []).map((gid) => guildLabel(source.client, gid)).join('\n- ') || 'None';
    const c = views.container();
    views.headline(
        c,
        `### ${views.withEmoji(emojis.vip, `Premium User — ${escapeMarkdown(truncate(target.tag || target.username, 60))}`)}\n`
        + `${views.withEmoji(emojis.dot, `**User:** <@${target.id}> (\`${target.id}\`)`)}\n`
        + `${views.withEmoji(emojis.duration, `**Expires:** ${formatExpiry(plan.expiresAt)}`)}\n`
        + `${views.withEmoji(emojis.dot, `**Server Quota:** \`${plan.claimedGuilds?.length || 0}/${plan.serverQuota || 1}\``)}\n`
        + `${views.withEmoji(emojis.dot, `**Granted By:** ${plan.addedBy ? `<@${plan.addedBy}>` : 'Bot Owner'}`)}`,
        safeUrl(target.displayAvatarURL?.({ size: 256 })),
    );
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(`**Claimed Servers**\n- ${claimed}`));

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'premium',
    aliases: ['puser'],
    data: command('premiumuser', 'Check a user\'s Premium subscription and claimed server slots')
        .addUserOption((opt) => opt.setName('user').setDescription('User to inspect').setRequired(false)),
    execute(interaction) {
        return runPremiumUser(interaction);
    },
    executePrefix(message, args) {
        return runPremiumUser(message, args);
    },
};
