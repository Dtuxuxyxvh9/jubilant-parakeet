'use strict';

const emojis = require('../emojis');
const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');
const { say } = require('../handlers/guards');
const views = require('../ui/views');

const ALIAS_MAP = {
    clear: 'none',
    off: 'none',
    reset: 'none',
    none: 'none',
    '8d': '3d',
    bass: 'bassboost',
};

module.exports = {
    category: 'playback',
    aliases: ['eq', 'filters'],
    data: command('filter', 'Apply an audio filter')
        .addStringOption((option) => option
            .setName('name')
            .setDescription('Filter')
            .setRequired(true)
            .addChoices({ name: 'None', value: 'none' }, ...views.FILTERS.map((name) => ({ name: views.FILTER_LABELS[name], value: name })))),

    execute(interaction, ctx) {
        return queueAction(interaction, ctx, (queue, t) => actions.setFilter(queue, t, interaction.options.getString('name', true)));
    },

    executePrefix(message, args, ctx) {
        const raw = args[0]?.toLowerCase();
        if (!raw) {
            const list = ['none', ...views.FILTERS].map((f) => `\`${f}\``).join(', ');
            return say(message, `Usage: \`${ctx.prefix}filter <name>\`\n-# ${emojis.dot} Available: ${list}`, { emoji: emojis.info });
        }
        const name = ALIAS_MAP[raw] || raw;
        return queueAction(message, ctx, (queue, t) => actions.setFilter(queue, t, name));
    },
};
