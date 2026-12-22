'use strict';

const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');

module.exports = {
    category: 'queue',
    aliases: ['sh'],
    data: command('shuffle', 'Shuffle the queue'),

    execute(source, ctx) {
        return queueAction(source, ctx, (queue, t) => actions.shuffle(queue, t));
    },
};
