'use strict';

const emojis = require('../emojis');
const { createReactionCommand } = require('../features/fun');

const src = (api, endpoint) => ({ api, endpoint });

module.exports = createReactionCommand({
    name: 'kiss',
    aliases: ['smooch'],
    title: 'Kiss',
    emoji: emojis.like,
    description: 'Send a sweet kiss to someone',
    sources: [src('nekos.best', 'kiss'), src('otakugifs', 'kiss')],
    messages: {
        solo: (a) => `${a} sends a kiss into the chat!`,
        self: (a) => `${a} blows a kiss to themselves!`,
        bot: (a, b) => `${a} gives ${b} a sweet little kiss!`,
        target: (a, t) => `${a} kisses ${t} affectionately!`,
    },
});
