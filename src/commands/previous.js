'use strict';

const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');

module.exports = {
    category: 'playback',
    aliases: ['prev', 'back'],
    data: command('previous', 'Play the previous song again'),

    execute(source, ctx) {
        return queueAction(source, ctx, (queue, t) => actions.previous(queue, t));
    },
};
