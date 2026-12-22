'use strict';

const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');

module.exports = {
    category: 'playback',
    aliases: ['ap', 'auto'],
    data: command('autoplay', 'Turn autoplay of related songs on or off'),

    execute(source, ctx) {
        return queueAction(source, ctx, (queue, t) => actions.toggleAutoplay(queue, t));
    },
};
