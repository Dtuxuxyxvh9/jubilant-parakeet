'use strict';

const emojis = require('../emojis');
const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');
const { parseTime } = require('../core/format');
const { say } = require('../handlers/guards');

module.exports = {
    category: 'playback',
    data: command('seek', 'Jump to a time in the current song')
        .addStringOption((option) => option.setName('time').setDescription('For example 1:30 or 90').setRequired(true).setMaxLength(10)),

    execute(interaction, ctx) {
        const seconds = parseTime(interaction.options.getString('time', true));
        return queueAction(interaction, ctx, (queue, t) => actions.seek(queue, t, seconds));
    },

    executePrefix(message, args, ctx) {
        if (!args[0]) return say(message, `Usage: \`${ctx.prefix}seek <1:30 or 90>\``, { emoji: emojis.info });
        const seconds = parseTime(args[0]);
        return queueAction(message, ctx, (queue, t) => actions.seek(queue, t, seconds));
    },
};
