'use strict';

const emojis = require('../emojis');
const { isInteraction } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function buildPingContainer(client, restMs) {
    const wsPing = Math.max(0, Math.round(client.ws.ping || 0));
    const nodes = [...(client.music?.kazagumo?.shoukaku?.nodes?.values() || [])];
    const nodeLines = nodes.length
        ? nodes.map((n) => `${views.withEmoji(n.state === 1 ? emojis.check : emojis.warn, `Node **${n.name}**: ${n.state === 1 ? 'Connected' : 'Disconnected'}`)}`).join('\n')
        : views.withEmoji(emojis.dot, 'No Lavalink nodes configured');

    const c = views.container();
    c.addTextDisplayComponents(views.text(
        `### ${views.withEmoji(emojis.statsActivity, 'Pong! Latency Check')}\n`
        + `${views.withEmoji(emojis.statsOverview, `**WebSocket Heartbeat:** \`${wsPing}ms\``)}\n`
        + `${views.withEmoji(emojis.timer, `**REST Round-Trip:** \`${restMs}ms\``)}\n`
        + nodeLines,
    ));
    return { components: [c], flags: views.V2, allowedMentions: { parse: [] } };
}

async function runPing(source, { client }) {
    const started = Date.now();
    const initial = buildPingContainer(client, 0);
    if (isInteraction(source)) {
        await source.reply(initial);
        const restMs = Math.max(1, Date.now() - started);
        return source.editReply(buildPingContainer(client, restMs));
    }
    const msg = await source.reply(initial);
    const restMs = Math.max(1, Date.now() - started);
    return msg.edit?.(buildPingContainer(client, restMs)).catch(() => msg);
}

module.exports = {
    category: 'utility',
    aliases: ['latency'],
    data: command('ping', 'Check bot WebSocket and REST API latency'),
    execute(interaction, ctx) {
        return runPing(interaction, ctx);
    },
    executePrefix(message, _args, ctx) {
        return runPing(message, ctx);
    },
};
