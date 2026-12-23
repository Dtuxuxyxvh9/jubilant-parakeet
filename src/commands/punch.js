'use strict';

const emojis = require('../emojis');
const { createReactionCommand } = require('../features/fun');

const src = (api, endpoint) => ({ api, endpoint });

module.exports = createReactionCommand({
    name: 'punch',
    aliases: ['hit'],
    title: 'Punch',
    emoji: emojis.catFun,
    description: 'Send a playful anime punch at someone',
    sources: [src('nekos.best', 'punch'), src('otakugifs', 'punch')],
    messages: {
        solo: (a) => `${a} shadow-boxes the air!`,
        self: (a) => `${a} somehow punched themselves!`,
        bot: (a, b) => `${a} throws a punch at ${b}, who dodges effortlessly!`,
        target: (a, t) => `${a} lands a dramatic punch on ${t}!`,
    },
});
