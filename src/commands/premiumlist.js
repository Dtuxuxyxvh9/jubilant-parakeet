'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry, formatRelativeDuration } = require('../core/duration');
const { requireOwner } = require('../core/permissions');
const { guildLabel, sendPaginatedList } = require('../features/premium');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runPremiumList(source) {
    const auth = requireOwner(source, source.client, '`premiumlist`');
    if (!auth.ok) return auth.reply();

    const users = stores.getAllUserPremium().map((u) => ({
        line: `${views.withEmoji(emojis.premiumUser, `<@${u.userId}> (\`${u.userId}\`)`)} · \`${u.claimedGuilds?.length || 0}/${u.serverQuota || 1}\` slots · ${formatExpiry(u.expiresAt)}`,
    }));
    const guilds = stores.getAllGuildPremium().map((g) => ({
        line: `${views.withEmoji(emojis.premiumServer, guildLabel(source.client, g.guildId))} · ${formatExpiry(g.expiresAt)}`,
    }));
    const codes = stores.getAllPremiumCodes({ unusedOnly: true }).map((c) => ({
        line: `${views.withEmoji(emojis.verified, `Code \`${c.code}\``)} · ${c.target} · ${c.durationMs ? formatRelativeDuration(c.durationMs) : 'Permanent'}`,
    }));

    const items = [...users, ...guilds, ...codes];
    return sendPaginatedList(source, {
        items,
        pageSize: 8,
        emptyText: 'No active Premium users, servers, or unused codes.',
        renderPage: (slice, page, totalPages, total) => {
            const c = views.container();
            c.addTextDisplayComponents(views.text(
                `### ${views.withEmoji(emojis.vip, `Premium Registry [${total}]`)}\n`
                + `-# Users: \`${users.length}\` · Servers: \`${guilds.length}\` · Unused Codes: \`${codes.length}\``,
            ));
            c.addSeparatorComponents(views.separator());
            c.addTextDisplayComponents(views.text(slice.map((item, idx) => `\`${page * 8 + idx + 1}.\` ${item.line}`).join('\n')));
            c.addTextDisplayComponents(views.text(`-# Page ${page + 1}/${totalPages}`));
            return c;
        },
    });
}

module.exports = {
    category: 'premium',
    aliases: ['plist'],
    data: command('premiumlist', 'List all active Premium users, servers, and unused codes (Owner only)'),
    execute(interaction) {
        return runPremiumList(interaction);
    },
    executePrefix(message) {
        return runPremiumList(message);
    },
};
