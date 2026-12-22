'use strict';

const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');

module.exports = {
    category: 'playback',
    aliases: ['unpause'],
    data: command('resume', 'Resume the music'),

    execute(source, ctx) {
        return queueAction(source, ctx, (queue, t) => actions.resume(queue, t));
    },
};
