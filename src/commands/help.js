'use strict';

const { MessageFlags } = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const i18n = require('../core/i18n');
const { isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

const CATEGORY_ORDER = [
    'playback',
    'queue',
    'favourites',
    'utility',
    'fun',
    'afk',
    'image',
    'giveaway',
    'premium',
    'settings',
    'owner',
];

function formatUptime(ms) {
    const minutes = Math.floor(ms / 60_000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    return [days ? `${days}d` : null, hours ? `${hours}h` : null, `${minutes % 60}m`].filter(Boolean).join(' ');
}

async function collectStats(client) {
    const local = { servers: client.guilds.cache.size, active: client.music?.kazagumo?.players?.size ?? 0 };
    if (!client.shard) return local;
    try {
        const results = await client.shard.broadcastEval((c) => ({
            servers: c.guilds.cache.size,
            active: c.music?.kazagumo?.players?.size ?? 0,
        }));
        return results.reduce((sum, item) => ({ servers: sum.servers + item.servers, active: sum.active + item.active }), { servers: 0, active: 0 });
    } catch {
        return local;
    }
}

function inviteUrl(client) {
    const id = client.user?.id || config.discord.clientId;
    if (!id) return null;
    return `https://discord.com/oauth2/authorize?client_id=${id}&permissions=3230720&scope=bot%20applications.commands`;
}

async function buildHelpPayload({ t, client, prefix }, { category = 'home', page = 0 } = {}) {
    const commands = [...client.commands.values()]
        .sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || a.data.name.localeCompare(b.data.name))
        .map((cmd) => {
            const key = `commands.${cmd.data.name}.description`;
            const localized = i18n.t(t.lang, key);
            return {
                name: cmd.data.name,
                id: client.commandIds?.get(cmd.data.name),
                category: cmd.category,
                aliases: cmd.aliases || [],
                description: localized === key ? cmd.data.description : localized,
            };
        });
    const stats = await collectStats(client);
    return views.helpView(t, {
        commands,
        prefix,
        category,
        page,
        botAvatar: client.user?.displayAvatarURL?.({ size: 256 }) || null,
        botName: client.user?.username || 'Auralis',
        invite: inviteUrl(client),
        stats: { ...stats, uptime: formatUptime(client.uptime || 0), ping: Math.max(0, Math.round(client.ws.ping || 0)) },
    });
}

function findCommand(client, rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return null;
    const resolved = client.commands.has(q) ? q : client.aliases?.get(q);
    return resolved ? client.commands.get(resolved) : null;
}

async function showHelp(source, ctx, query = null) {
    const { client, prefix, t } = ctx;
    const q = query?.trim().toLowerCase();

    if (q) {
        if (q === 'all' || q === 'home' || CATEGORY_ORDER.includes(q)) {
            const payload = await buildHelpPayload(ctx, { category: q, page: 0 });
            return respond(source, payload);
        }
        const matched = findCommand(client, q);
        if (matched) {
            const body = matched.data.toJSON();
            const key = `commands.${body.name}.description`;
            const localized = i18n.t(t.lang, key);
            const payload = views.commandDetailView(t, {
                command: {
                    name: body.name,
                    category: matched.category,
                    aliases: matched.aliases || [],
                    description: localized === key ? body.description : localized,
                    options: body.options || [],
                    defaultMemberPermissions: body.default_member_permissions || null,
                },
                id: client.commandIds?.get(body.name),
                prefix,
                botAvatar: client.user?.displayAvatarURL?.({ size: 256 }) || null,
            });
            return respond(source, payload);
        }
        return say(source, `No command or category matching \`${q}\` was found.`, { emoji: emojis.info });
    }

    const payload = await buildHelpPayload(ctx, { category: 'home', page: 0 });
    return respond(source, payload);
}

async function handleHelpInteraction(interaction, ctx) {
    const id = interaction.customId;
    let category = 'home';
    let page = 0;

    if (id === views.ID.helpCategory) {
        category = interaction.values[0] || 'home';
    } else if (id.startsWith(views.ID.helpPage)) {
        const rest = id.slice(views.ID.helpPage.length);
        const [cat, pageStr] = rest.split(':');
        category = cat || 'home';
        page = Number(pageStr) || 0;
    }

    const payload = await buildHelpPayload(ctx, { category, page });
    return interaction.update({ ...payload, flags: payload.flags & ~MessageFlags.Ephemeral });
}

const builder = command('help', 'Show commands and bot information')
    .addStringOption((opt) => opt
        .setName('query')
        .setDescription('Optional command name or category to open directly')
        .setRequired(false));

module.exports = {
    category: 'settings',
    aliases: ['h', 'commands'],
    data: builder,
    handleHelpInteraction,
    buildHelpPayload,

    async autocomplete(interaction) {
        const focused = interaction.options.getFocused().toLowerCase();
        const catChoices = CATEGORY_ORDER.map((cat) => ({
            name: `Category: ${views.CATEGORY_META[cat]?.label || cat}`,
            value: cat,
        }));
        const cmdChoices = [...interaction.client.commands.values()].map((cmd) => ({
            name: `/${cmd.data.name} — ${cmd.data.description}`.slice(0, 100),
            value: cmd.data.name,
        }));
        const all = [...catChoices, ...cmdChoices];
        const filtered = focused
            ? all.filter((c) => c.name.toLowerCase().includes(focused) || c.value.includes(focused))
            : all;
        return interaction.respond(filtered.slice(0, 25));
    },

    execute(interaction, ctx) {
        const query = interaction.options?.getString?.('query') || null;
        return showHelp(interaction, ctx, query);
    },

    executePrefix(message, args, ctx) {
        return showHelp(message, ctx, args[0] || null);
    },
};
