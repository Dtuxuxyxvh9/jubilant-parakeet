'use strict';

const emojis = require('../emojis');
const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');
const { say } = require('../handlers/guards');

module.exports = {
    category: 'queue',
    aliases: ['rm', 'del'],
    data: command('remove', 'Remove a song from the queue')
        .addIntegerOption((option) => option.setName('position').setDescription('Position in the queue').setRequired(true).setMinValue(1)),

    execute(interaction, ctx) {
        return queueAction(interaction, ctx, (queue, t) => actions.remove(queue, t, interaction.options.getInteger('position', true)));
    },

    executePrefix(message, args, ctx) {
        const pos = Number.parseInt(args[0], 10);
        if (!Number.isInteger(pos)) return say(message, `Usage: \`${ctx.prefix}remove <position>\``, { emoji: emojis.info });
        return queueAction(message, ctx, (queue, t) => actions.remove(queue, t, pos));
    },
};
