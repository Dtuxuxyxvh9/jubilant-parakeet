'use strict';

const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');

module.exports = {
    category: 'queue',
    aliases: ['clearqueue', 'cq'],
    data: command('clear', 'Remove every upcoming song from the queue'),

    execute(source, ctx) {
        return queueAction(source, ctx, (queue, t) => actions.clear(queue, t));
    },
};
