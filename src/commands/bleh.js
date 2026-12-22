'use strict';

const emojis = require('../emojis');
const { createReactionCommand } = require('../features/fun');

const src = (api, endpoint) => ({ api, endpoint });

module.exports = createReactionCommand({
    name: 'bleh',
    aliases: ['blep', 'tongue'],
    title: 'Bleh',
    emoji: emojis.dance,
    description: 'Stick your tongue out playfully',
    sources: [src('nekos.best', 'smug'), src('nekos.best', 'wink'), src('otakugifs', 'laugh')],
    messages: {
        solo: (a) => `${a} goes bleh~`,
        self: (a) => `${a} pulls a silly face!`,
        bot: (a, b) => `${a} playfully teases ${b}: bleh!`,
        target: (a, t) => `${a} goes bleh at ${t}!`,
    },
});
