'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatTimestamp } = require('../core/duration');
const { escapeMarkdown, truncate } = require('../core/format');
const { respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function runAfkList(source) {
    const guild = source.guild;
    const allAfks = stores.getGuildAfks(guild.id);
    // Filter global entries down to users actually in this guild when cached
    const relevant = allAfks.filter((entry) => entry.scopeId === guild.id || guild.members.cache.has(entry.userId));

    if (!relevant.length) {
        return say(source, 'No members are currently AFK in this server.', { emoji: emojis.info });
    }

    const lines = relevant.slice(0, 20).map((entry, idx) => {
        const tag = entry.scopeId === 'GLOBAL' ? 'Global' : 'Server';
        return `\`${idx + 1}.\` <@${entry.userId}> [${tag}] — **${escapeMarkdown(truncate(entry.reason, 80))}** (${formatTimestamp(entry.since, 'R')})`;
    });
    const extra = relevant.length > 20 ? `\n-# Showing first 20 of ${relevant.length} AFK members` : '';

    const c = views.container();
    c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.idle, `AFK Members (${relevant.length})`)}`));
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(lines.join('\n') + extra));
    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'afk',
    aliases: ['afks'],
    data: command('afklist', 'List members who are currently AFK in this server'),
    execute(interaction) {
        return runAfkList(interaction);
    },
    executePrefix(message) {
        return runAfkList(message);
    },
};
