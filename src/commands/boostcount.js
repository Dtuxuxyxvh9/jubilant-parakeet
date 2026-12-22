'use strict';

const emojis = require('../emojis');
const { formatTimestamp } = require('../core/duration');
const { safeUrl, escapeMarkdown, truncate } = require('../core/format');
const { respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function runBoostCount(source) {
    const guild = source.guild;
    const count = guild.premiumSubscriptionCount || 0;
    const tier = guild.premiumTier || 0;
    const nextTarget = tier === 0 ? 2 : tier === 1 ? 7 : tier === 2 ? 14 : null;
    const boosters = [...(guild.members?.cache?.values() || [])]
        .filter((m) => m.premiumSinceTimestamp)
        .sort((a, b) => a.premiumSinceTimestamp - b.premiumSinceTimestamp);

    const c = views.container();
    views.headline(
        c,
        `### ${views.withEmoji(emojis.vip, `${escapeMarkdown(truncate(guild.name, 70))} — Server Boosts`)}\n`
        + `${views.withEmoji(emojis.gwy, `**Total Boosts:** \`${count}\` · **Tier:** \`Level ${tier}\``)}\n`
        + `${views.withEmoji(emojis.dot, nextTarget ? `**Next Tier:** \`${Math.max(0, nextTarget - count)}\` more boost(s) for Level ${tier + 1}` : 'Maximum Boost Tier reached!')}`,
        safeUrl(guild.iconURL?.({ size: 256 })),
    );

    if (boosters.length) {
        c.addSeparatorComponents(views.separator());
        const list = boosters.slice(0, 15).map((m, idx) =>
            `\`${idx + 1}.\` <@${m.id}> — since ${formatTimestamp(m.premiumSinceTimestamp, 'R')}`);
        const extra = boosters.length > 15 ? `\n-# +${boosters.length - 15} more boosters` : '';
        c.addTextDisplayComponents(views.text(`**${views.withEmoji(emojis.wickarrow, `Active Boosters (${boosters.length})`)}**\n${list.join('\n')}${extra}`));
    }

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['boosts'],
    data: command('boostcount', 'Show server boost count, tier, and active boosters'),
    execute(interaction) {
        return runBoostCount(interaction);
    },
    executePrefix(message) {
        return runBoostCount(message);
    },
};
