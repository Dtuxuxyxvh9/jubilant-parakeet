'use strict';

const emojis = require('../emojis');
const { command } = require('./_shared');
const { respond, say } = require('../handlers/guards');
const views = require('../ui/views');

function showQueue(source, { t, manager }, page) {
    const player = manager.getQueue(source.guildId);
    if (!player?.queue?.current) return say(source, t('commands.nowplaying.no_track'), { emoji: emojis.info });
    const snap = manager.snapshot(player);
    return respond(source, views.queueView(t, { current: snap.song, upcoming: snap.upcoming, page }));
}

module.exports = {
    category: 'queue',
    aliases: ['q'],
    data: command('queue', 'Show the songs in the queue')
        .addIntegerOption((option) => option.setName('page').setDescription('Page number').setMinValue(1)),

    execute(interaction, ctx) {
        const page = (interaction.options.getInteger('page') ?? 1) - 1;
        return showQueue(interaction, ctx, page);
    },

    executePrefix(message, args, ctx) {
        const raw = Number.parseInt(args[0], 10);
        const page = Number.isInteger(raw) && raw > 0 ? raw - 1 : 0;
        return showQueue(message, ctx, page);
    },
};
