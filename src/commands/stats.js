'use strict';

const os = require('node:os');
const { version: djsVersion } = require('discord.js');
const emojis = require('../emojis');
const { formatRelativeDuration } = require('../core/duration');
const { respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function collectShardTotals(client) {
    const players = [...(client.music?.kazagumo?.players?.values() || [])];
    const local = {
        guilds: client.guilds.cache.size,
        users: client.guilds.cache.reduce((sum, g) => sum + (g.memberCount || 0), 0),
        players: players.length,
        playing: players.filter((p) => p.playing && !p.paused).length,
        queued: players.reduce((sum, p) => sum + (p.queue?.length || 0) + (p.queue?.current ? 1 : 0), 0),
    };
    if (!client.shard) return { ...local, shards: 1 };
    try {
        const res = await client.shard.broadcastEval((c) => {
            const list = [...(c.music?.kazagumo?.players?.values() || [])];
            return {
                guilds: c.guilds.cache.size,
                users: c.guilds.cache.reduce((sum, g) => sum + (g.memberCount || 0), 0),
                players: list.length,
                playing: list.filter((p) => p.playing && !p.paused).length,
                queued: list.reduce((sum, p) => sum + (p.queue?.length || 0) + (p.queue?.current ? 1 : 0), 0),
            };
        });
        return res.reduce((acc, item) => ({
            guilds: acc.guilds + item.guilds,
            users: acc.users + item.users,
            players: acc.players + item.players,
            playing: acc.playing + item.playing,
            queued: acc.queued + item.queued,
            shards: res.length,
        }), { guilds: 0, users: 0, players: 0, playing: 0, queued: 0, shards: res.length });
    } catch {
        return { ...local, shards: client.shard.count || 1 };
    }
}

async function runStats(source, { client }) {
    const totals = await collectShardTotals(client);
    const mem = process.memoryUsage();
    const rssMb = (mem.rss / 1024 / 1024).toFixed(1);
    const heapMb = (mem.heapUsed / 1024 / 1024).toFixed(1);
    const ping = Math.max(0, Math.round(client.ws.ping || 0));
    const nodes = [...(client.music?.kazagumo?.shoukaku?.nodes?.values() || [])];

    const c = views.container();
    views.headline(
        c,
        `### ${views.withEmoji(emojis.streaming, `${client.user?.username || 'Auralis'} — System & Music Stats`)}\n`
        + `${views.withEmoji(emojis.dot, `**Servers:** \`${totals.guilds.toLocaleString()}\` · **Users:** \`${totals.users.toLocaleString()}\` · **Shards:** \`${totals.shards}\``)}`,
        client.user?.displayAvatarURL?.({ size: 256 }),
    );
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(
        `**${views.withEmoji(emojis.play, 'Music Engine')}**\n`
        + `${views.withEmoji(emojis.dot, `Active Players: \`${totals.players}\` (\`${totals.playing}\` playing)`)}\n`
        + `${views.withEmoji(emojis.dot, `Queued Tracks: \`${totals.queued}\``)}\n`
        + `${views.withEmoji(emojis.dot, `Lavalink Nodes: \`${nodes.filter((n) => n.state === 1).length}/${nodes.length}\` online`)}`,
    ));
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(
        `**${views.withEmoji(emojis.developer, 'Runtime & Host')}**\n`
        + `${views.withEmoji(emojis.dot, `Memory: \`${heapMb} MB\` heap / \`${rssMb} MB\` RSS`)}\n`
        + `${views.withEmoji(emojis.dot, `CPU: \`${os.cpus().length} cores\` · Platform: \`${process.platform}\``)}\n`
        + `${views.withEmoji(emojis.duration, `Uptime: \`${formatRelativeDuration(client.uptime || 0)}\` · Ping: \`${ping}ms\` · d.js \`v${djsVersion}\``)}`,
    ));

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['statistics'],
    data: command('stats', 'Show live bot, shard, memory, and player statistics'),
    execute(interaction, ctx) {
        return runStats(interaction, ctx);
    },
    executePrefix(message, _args, ctx) {
        return runStats(message, ctx);
    },
};
