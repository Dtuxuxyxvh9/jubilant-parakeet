'use strict';

const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');

const MODE_MAP = {
    off: 'none',
    none: 'none',
    disable: 'none',
    song: 'track',
    track: 'track',
    single: 'track',
    queue: 'queue',
    all: 'queue',
};

module.exports = {
    category: 'playback',
    aliases: ['repeat', 'l'],
    data: command('loop', 'Repeat the current song or the whole queue')
        .addStringOption((option) => option
            .setName('mode')
            .setDescription('Loop mode')
            .setRequired(true)
            .addChoices(
                { name: 'Off', value: 'none' },
                { name: 'Song', value: 'track' },
                { name: 'Queue', value: 'queue' },
            )),

    execute(interaction, ctx) {
        const mode = interaction.options.getString('mode', true);
        return queueAction(interaction, ctx, (queue, t) => actions.setLoop(queue, t, mode));
    },

    executePrefix(message, args, ctx) {
        const raw = args[0]?.toLowerCase();
        const mode = raw ? MODE_MAP[raw] : undefined;
        return queueAction(message, ctx, (queue, t) => actions.setLoop(queue, t, mode));
    },
};
