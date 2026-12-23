'use strict';

const { ButtonStyle, ComponentType } = require('discord.js');
const emojis = require('../emojis');
const { parseDuration, formatExpiry } = require('../core/duration');
const { isOwner } = require('../core/permissions');
const { escapeMarkdown, truncate } = require('../core/format');
const { extractId } = require('./resolve');
const { actorOf, isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');

const DURATION_HELP = 'Examples: `24h`, `7d`, `2w`, `1m` (30d), `1y`, `permanent`.';

function parseAccessDuration(raw, { defaultPermanent = true } = {}) {
    if (!raw && !defaultPermanent) return { ok: false, permanent: false, ms: null };
    return parseDuration(raw, { allowPermanent: true, defaultUnitMonths: true });
}

function guildLabel(client, guildId) {
    const guild = client.guilds.cache.get(guildId);
    return guild ? `**${escapeMarkdown(truncate(guild.name, 45))}** (\`${guildId}\`)` : `\`${guildId}\``;
}

/**
 * Resolve either { kind: 'guild', id, rest } or { kind: 'user', id, rest } from prefix args.
 */
async function resolvePremiumTarget(source, args = []) {
    const client = source.client;
    if (!args.length) {
        return source.guild ? { kind: 'guild', id: source.guild.id, rest: [] } : null;
    }

    const first = args[0].toLowerCase();
    if (['server', 'guild', 's', 'g'].includes(first)) {
        const second = args[1];
        if (!second || ['here', 'this', 'current'].includes(second.toLowerCase())) {
            return source.guild ? { kind: 'guild', id: source.guild.id, rest: args.slice(second ? 2 : 1) } : null;
        }
        const gid = extractId(second);
        if (gid) return { kind: 'guild', id: gid, rest: args.slice(2) };
        if (parseAccessDuration(second, { defaultPermanent: false }).ok && source.guild) {
            return { kind: 'guild', id: source.guild.id, rest: args.slice(1) };
        }
        return null;
    }

    if (['user', 'u', 'member'].includes(first)) {
        const uid = extractId(args[1]);
        if (uid) return { kind: 'user', id: uid, rest: args.slice(2) };
        return null;
    }

    if (['here', 'this', 'current'].includes(first)) {
        return source.guild ? { kind: 'guild', id: source.guild.id, rest: args.slice(1) } : null;
    }

    // Check explicit user mention <@id> first
    const rawFirst = args[0];
    if (/^<@!?\d{17,20}>$/.test(rawFirst)) {
        const uid = extractId(rawFirst);
        return { kind: 'user', id: uid, rest: args.slice(1) };
    }

    // Raw snowflake: check guild cache first, then Discord user fetch
    const id = extractId(rawFirst);
    if (id) {
        if (client.guilds.cache.has(id)) return { kind: 'guild', id, rest: args.slice(1) };
        const user = await client.users.fetch(id).catch(() => null);
        if (user) return { kind: 'user', id: user.id, rest: args.slice(1) };
        return { kind: 'guild', id, rest: args.slice(1) };
    }

    // Direct duration in current guild (`premiumadd 30d`)
    if (parseAccessDuration(rawFirst, { defaultPermanent: false }).ok && source.guild) {
        return { kind: 'guild', id: source.guild.id, rest: args };
    }

    return null;
}

async function sendPaginatedList(source, { items, pageSize = 8, renderPage, emptyText }) {
    if (!items.length) return say(source, emptyText, { emoji: emojis.info });

    const actor = actorOf(source);
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    let page = 0;
    const prefix = `plist_${actor.id}_${Date.now()}`;

    const build = (p, disableAll = false) => {
        const slice = items.slice(p * pageSize, (p + 1) * pageSize);
        const c = renderPage(slice, p, totalPages, items.length);
        if (totalPages > 1) {
            c.addActionRowComponents(views.row(
                views.button(`${prefix}:prev`, 'Previous', ButtonStyle.Secondary, emojis.arrowleft || emojis.previous).setDisabled(disableAll || p <= 0),
                views.button(`${prefix}:next`, 'Next', ButtonStyle.Secondary, emojis.arrowright).setDisabled(disableAll || p >= totalPages - 1),
                views.button(`${prefix}:close`, 'Close', ButtonStyle.Danger, emojis.cross).setDisabled(disableAll),
            ));
        }
        return { components: [c], flags: views.V2, allowedMentions: { parse: [] } };
    };

    const msg = isInteraction(source)
        ? await source.reply({ ...build(0), withResponse: true }).then((r) => r.resource?.message || source.fetchReply())
        : await respond(source, build(0));

    if (totalPages <= 1 || !msg?.createMessageComponentCollector) return null;

    const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 90_000 });
    collector.on('collect', async (btn) => {
        if (!btn.customId.startsWith(`${prefix}:`)) return null;
        if (btn.user.id !== actor.id && !isOwner(btn.user.id, source.client)) {
            return say(btn, 'Only the command author can paginate this list.', { emoji: emojis.warn });
        }
        const action = btn.customId.split(':')[1];
        if (action === 'close') {
            collector.stop('closed');
            return btn.message.delete().catch(() => undefined);
        }
        if (action === 'prev') page = Math.max(0, page - 1);
        if (action === 'next') page = Math.min(totalPages - 1, page + 1);
        return btn.update(build(page));
    });
    collector.on('end', (_c, reason) => {
        if (reason !== 'closed') msg.edit(build(page, true)).catch(() => undefined);
    });
    return null;
}

module.exports = {
    DURATION_HELP,
    parseAccessDuration,
    guildLabel,
    resolvePremiumTarget,
    sendPaginatedList,
    formatExpiry,
};
