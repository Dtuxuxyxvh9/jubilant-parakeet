'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry } = require('../core/duration');
const { requireOwner } = require('../core/permissions');
const { guildLabel, sendPaginatedList } = require('../features/premium');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runPremiumServers(source) {
    const auth = requireOwner(source, source.client, '`premiumservers`');
    if (!auth.ok) return auth.reply();

    const entries = stores.getAllGuildPremium();
    return sendPaginatedList(source, {
        items: entries,
        pageSize: 8,
        emptyText: 'No servers currently have active Premium.',
        renderPage: (slice, page, totalPages, total) => {
            const lines = slice.map((entry, idx) => {
                const n = page * 8 + idx + 1;
                const by = entry.claimedBy ? `claimed by <@${entry.claimedBy}>` : (entry.addedBy ? `by <@${entry.addedBy}>` : 'owner');
                return `\`${n}.\` ${guildLabel(source.client, entry.guildId)} — ${formatExpiry(entry.expiresAt)} (${by})`;
            });
            const c = views.container();
            c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.premiumServer, `Premium Servers [${total}]`)}`));
            c.addSeparatorComponents(views.separator());
            c.addTextDisplayComponents(views.text(lines.join('\n')));
            c.addTextDisplayComponents(views.text(`-# Page ${page + 1}/${totalPages}`));
            return c;
        },
    });
}

module.exports = {
    category: 'premium',
    aliases: ['pservers'],
    data: command('premiumservers', 'List all servers with active Premium (Owner only)'),
    execute(interaction) {
        return runPremiumServers(interaction);
    },
    executePrefix(message) {
        return runPremiumServers(message);
    },
};
