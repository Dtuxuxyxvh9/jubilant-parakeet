'use strict';

const emojis = require('../emojis');
const { createReactionCommand } = require('../features/fun');

const src = (api, endpoint) => ({ api, endpoint });

module.exports = createReactionCommand({
    name: 'slap',
    aliases: ['smack'],
    title: 'Slap',
    emoji: emojis.catFun,
    description: 'Playfully slap someone',
    sources: [src('nekos.best', 'slap'), src('otakugifs', 'slap')],
    messages: {
        solo: (a) => `${a} slaps the air dramatically!`,
        self: (a) => `${a} facepalms so hard it counts as a slap!`,
        bot: (a, b) => `${a} tries to slap ${b}... hey, watch the hardware!`,
        target: (a, t) => `${a} slaps ${t}! Ouch!`,
    },
});
