'use strict';

const config = require('../config');
const emojis = require('../emojis');
const { command, queueAction } = require('./_shared');
const actions = require('../music/actions');
const { checkVoice, say } = require('../handlers/guards');

module.exports = {
    category: 'playback',
    aliases: ['vol', 'v'],
    data: command('volume', 'Change the volume')
        .addIntegerOption((option) => option
            .setName('level')
            .setDescription(`Volume from 0 to ${config.bot.maxVolume}`)
            .setRequired(true)
            .setMinValue(0)
            .setMaxValue(config.bot.maxVolume)),

    execute(interaction, ctx) {
        return queueAction(interaction, ctx, (queue, t) => actions.setVolume(queue, t, interaction.options.getInteger('level', true)));
    },

    executePrefix(message, args, ctx) {
        if (!args[0]) {
            const check = checkVoice(message, ctx.manager, ctx.t);
            if (check.error) return say(message, check.error, { emoji: check.emoji });
            const vol = check.queue.volume ?? config.bot.defaultVolume;
            return say(message, ctx.t('commands.nowplaying.volume', { volume: vol }), { emoji: vol === 0 ? emojis.voldown : emojis.volup });
        }
        const level = /^\d+$/.test(args[0]) ? Number(args[0]) : NaN;
        return queueAction(message, ctx, (queue, t) => actions.setVolume(queue, t, level));
    },
};
