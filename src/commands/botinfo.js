'use strict';

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, version: djsVersion } = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const { formatRelativeDuration } = require('../core/duration');
const { getOwnerIds } = require('../core/permissions');
const { safeUrl } = require('../core/format');
const { respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function inviteUrl(client) {
    const id = client.user?.id || config.discord.clientId;
    if (!id) return '';
    return `https://discord.com/oauth2/authorize?client_id=${id}&permissions=3230720&scope=bot%20applications.commands`;
}

async function runBotInfo(source, { client }) {
    const nodes = [...(client.music?.kazagumo?.shoukaku?.nodes?.values() || [])];
    const readyNodes = nodes.filter((n) => n.state === 1 || n.state === 'CONNECTED').length;
    const owners = getOwnerIds(client).map((id) => `<@${id}>`).join(', ') || 'Not configured';
    const ping = Math.max(0, Math.round(client.ws.ping || 0));

    const c = views.container();
    views.headline(
        c,
        `### ${views.withEmoji(emojis.developer, `${client.user?.username || 'Auralis'} — Bot Information`)}\n`
        + `${views.withEmoji(emojis.owner, `**Developer / Owner:** ${owners}`)}\n`
        + `${views.withEmoji(emojis.dot, `**Commands:** \`${client.commands.size}\` · **Node.js:** \`${process.version}\` · **discord.js:** \`v${djsVersion}\``)}`,
        client.user?.displayAvatarURL?.({ size: 256 }),
    );
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(
        `${views.withEmoji(emojis.streaming, `**Servers:** \`${client.guilds.cache.size}\` · **Cached Users:** \`${client.users.cache.size}\``)}\n`
        + `${views.withEmoji(emojis.duration, `**Uptime:** \`${formatRelativeDuration(client.uptime || 0)}\` · **WS Ping:** \`${ping}ms\``)}\n`
        + `${views.withEmoji(emojis.check, `**Lavalink Nodes:** \`${readyNodes}/${nodes.length}\` connected`)}\n`
        + `${views.withEmoji(emojis.info, `**Default Prefix:** \`${config.bot.prefix}\` (supports slash & no-prefix access)`)}`,
    ));

    const linkButtons = [
        inviteUrl(client) && ['Invite Bot', inviteUrl(client), emojis.add],
        safeUrl(config.bot.supportServer) && ['Support Server', config.bot.supportServer, emojis.info],
        safeUrl(config.bot.website) && ['Website', config.bot.website, emojis.arrowright],
    ].filter(Boolean);

    if (linkButtons.length) {
        c.addActionRowComponents(views.row(...linkButtons.map(([label, url, emoji]) => {
            const btn = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);
            if (emoji) btn.setEmoji(emoji);
            return btn;
        })));
    }

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['bi', 'about'],
    data: command('botinfo', 'Show detailed information about the bot'),
    execute(interaction, ctx) {
        return runBotInfo(interaction, ctx);
    },
    executePrefix(message, _args, ctx) {
        return runBotInfo(message, ctx);
    },
};
