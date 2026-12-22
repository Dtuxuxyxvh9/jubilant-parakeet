'use strict';

const emojis = require('../emojis');
const { createReactionCommand } = require('../features/fun');

const src = (api, endpoint) => ({ api, endpoint });

module.exports = createReactionCommand({
    name: 'pat',
    aliases: ['headpat'],
    title: 'Headpat',
    emoji: emojis.like,
    description: 'Give someone gentle headpats',
    sources: [src('nekos.best', 'pat'), src('otakugifs', 'pat')],
    messages: {
        solo: (a) => `${a} is waiting for headpats!`,
        self: (a) => `${a} pats themselves on the head. Good job!`,
        bot: (a, b) => `${a} gently pats ${b}!`,
        target: (a, t) => `${a} gives ${t} gentle headpats!`,
    },
});
