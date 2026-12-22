'use strict';

const emojis = require('../emojis');
const { createReactionCommand } = require('../features/fun');

const src = (api, endpoint) => ({ api, endpoint });

module.exports = createReactionCommand({
    name: 'hug',
    aliases: ['cuddleup'],
    title: 'Hug',
    emoji: emojis.like,
    description: 'Give someone a warm hug',
    sources: [src('nekos.best', 'hug'), src('otakugifs', 'hug')],
    messages: {
        solo: (a) => `${a} needs a big warm hug!`,
        self: (a) => `${a} wraps themselves in a cozy self-hug!`,
        bot: (a, b) => `${a} hugs ${b} tightly!`,
        target: (a, t) => `${a} gives ${t} a big warm hug!`,
    },
});
