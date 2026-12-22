'use strict';

const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');

module.exports = {
    category: 'playback',
    aliases: ['s', 'next'],
    data: command('skip', 'Skip the current song'),

    execute(source, ctx) {
        return queueAction(source, ctx, (queue, t) => actions.skip(queue, t));
    },
};
