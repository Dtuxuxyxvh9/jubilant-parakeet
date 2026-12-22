'use strict';

const { command } = require('./_shared');
const actions = require('../music/actions');
const { checkVoice, say } = require('../handlers/guards');

module.exports = {
    category: 'playback',
    aliases: ['dc', 'disconnect', 'leave'],
    data: command('stop', 'Stop the music, clear the queue and leave the voice channel'),

    async execute(source, { t, manager }) {
        const check = checkVoice(source, manager, t);
        if (check.error) return say(source, check.error, { emoji: check.emoji });
        const outcome = await actions.stop(check.queue, t, manager);
        return say(source, outcome.message, { emoji: outcome.emoji });
    },
};
