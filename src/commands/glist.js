'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatTimestamp } = require('../core/duration');
const { escapeMarkdown, truncate } = require('../core/format');
const { respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function runGList(source) {
    const all = stores.getGuildGiveaways(source.guild.id);
    if (!all.length) {
        return say(source, 'There are no giveaways recorded in this server.', { emoji: emojis.info });
    }

    const active = all.filter((g) => !g.ended);
    const ended = all.filter((g) => g.ended).slice(-5).reverse();

    const c = views.container();
    c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.gwy, `Server Giveaways (${active.length} active)`)}`));
    c.addSeparatorComponents(views.separator());

    if (active.length) {
        const lines = active.slice(0, 10).map((g, i) => {
            const url = `https://discord.com/channels/${g.guildId}/${g.channelId}/${g.messageId}`;
            const status = g.paused ? 'Paused' : `Ends ${formatTimestamp(g.endTime, 'R')}`;
            return `\`${i + 1}.\` [${escapeMarkdown(truncate(g.prize, 50))}](${url}) · \`${g.winnerCount}w\` · \`${(g.participants || []).length}\` entries · ${status}`;
        });
        c.addTextDisplayComponents(views.text(`**Active**\n${lines.join('\n')}`));
    } else {
        c.addTextDisplayComponents(views.text('No currently active giveaways.'));
    }

    if (ended.length) {
        c.addSeparatorComponents(views.separator());
        const lines = ended.map((g, i) => {
            const url = `https://discord.com/channels/${g.guildId}/${g.channelId}/${g.messageId}`;
            return `\`${i + 1}.\` [${escapeMarkdown(truncate(g.prize, 45))}](${url}) · Ended ${formatTimestamp(g.endedAt || g.endTime, 'R')}`;
        });
        c.addTextDisplayComponents(views.text(`**Recently Ended**\n${lines.join('\n')}`));
    }

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'giveaway',
    aliases: ['giveawaylist', 'giveaways'],
    data: command('glist', 'List active and recent giveaways in this server'),
    execute(interaction) {
        return runGList(interaction);
    },
    executePrefix(message) {
        return runGList(message);
    },
};
