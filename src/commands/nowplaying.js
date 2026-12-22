'use strict';

const emojis = require('../emojis');
const { command } = require('./_shared');
const { isInteraction, say } = require('../handlers/guards');

async function showNowPlaying(source, { t, manager }) {
    const player = manager.getQueue(source.guildId);
    const payload = manager.panelPayload(player);
    if (!payload) return say(source, t('commands.nowplaying.no_track'), { emoji: emojis.info });

    if (isInteraction(source)) {
        const response = await source.reply({ ...payload, withResponse: true });
        const message = response.resource?.message;
        if (message) manager.replacePanel(player.guildId, message);
        return message;
    }

    const message = await source.channel.send(payload);
    if (message) manager.replacePanel(player.guildId, message);
    return message;
}

module.exports = {
    category: 'playback',
    aliases: ['np', 'current'],
    data: command('nowplaying', 'Show the player panel again at the bottom of the chat'),

    execute(interaction, ctx) {
        return showNowPlaying(interaction, ctx);
    },

    executePrefix(message, _args, ctx) {
        return showNowPlaying(message, ctx);
    },
};
