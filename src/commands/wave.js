'use strict';

const emojis = require('../emojis');
const { createReactionCommand } = require('../features/fun');

const src = (api, endpoint) => ({ api, endpoint });

module.exports = createReactionCommand({
    name: 'wave',
    aliases: ['greet', 'hi'],
    title: 'Wave',
    emoji: emojis.catSocials,
    description: 'Wave hello to someone',
    sources: [src('nekos.best', 'wave'), src('otakugifs', 'wave')],
    messages: {
        solo: (a) => `${a} waves cheerfully to everyone!`,
        self: (a) => `${a} waves at themselves in the mirror!`,
        bot: (a, b) => `${a} waves hello to ${b}!`,
        target: (a, t) => `${a} waves happily at ${t}!`,
    },
});
