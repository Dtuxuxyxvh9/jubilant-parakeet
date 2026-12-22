'use strict';

const emojis = require('../emojis');
const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');
const { say } = require('../handlers/guards');

module.exports = {
    category: 'queue',
    aliases: ['mv'],
    data: command('move', 'Move a song to another position in the queue')
        .addIntegerOption((option) => option.setName('from').setDescription('Current position').setRequired(true).setMinValue(1))
        .addIntegerOption((option) => option.setName('to').setDescription('New position').setRequired(true).setMinValue(1)),

    execute(interaction, ctx) {
        const from = interaction.options.getInteger('from', true);
        const to = interaction.options.getInteger('to', true);
        return queueAction(interaction, ctx, (queue, t) => actions.move(queue, t, from, to));
    },

    executePrefix(message, args, ctx) {
        const from = Number.parseInt(args[0], 10);
        const to = Number.parseInt(args[1], 10);
        if (!Number.isInteger(from) || !Number.isInteger(to)) {
            return say(message, `Usage: \`${ctx.prefix}move <from> <to>\``, { emoji: emojis.info });
        }
        return queueAction(message, ctx, (queue, t) => actions.move(queue, t, from, to));
    },
};
