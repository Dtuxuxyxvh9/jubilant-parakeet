'use strict';

const { ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const { safeUrl } = require('../core/format');
const { respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function runInvite(source, { client }) {
    const id = client.user?.id || config.discord.clientId;
    const inviteLink = id
        ? `https://discord.com/oauth2/authorize?client_id=${id}&permissions=3230720&scope=bot%20applications.commands`
        : '';

    const c = views.container();
    c.addTextDisplayComponents(views.text(
        `### ${views.withEmoji(emojis.add, `Invite ${client.user?.username || 'Auralis'}`)}\n`
        + `${views.withEmoji(emojis.wickarrow, 'Add the bot to your server using the buttons below!')}`,
    ));

    const buttons = [];
    if (safeUrl(inviteLink)) {
        const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Invite Bot').setURL(inviteLink);
        if (emojis.add) b.setEmoji(emojis.add);
        buttons.push(b);
    }
    if (safeUrl(config.bot.supportServer)) {
        const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Support Server').setURL(config.bot.supportServer);
        if (emojis.info) b.setEmoji(emojis.info);
        buttons.push(b);
    }
    if (safeUrl(config.bot.website)) {
        const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Website').setURL(config.bot.website);
        if (emojis.arrowright) b.setEmoji(emojis.arrowright);
        buttons.push(b);
    }

    if (buttons.length) c.addActionRowComponents(views.row(...buttons));
    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['inv'],
    data: command('invite', 'Get the bot invite link and support server link'),
    execute(interaction, ctx) {
        return runInvite(interaction, ctx);
    },
    executePrefix(message, _args, ctx) {
        return runInvite(message, ctx);
    },
};
