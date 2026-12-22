'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { canManageGiveaways, resolveTargetGiveaway } = require('../features/giveaways');
const { isInteraction, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runGReroll(source, args = []) {
    if (!canManageGiveaways(source)) {
        return say(source, 'You need **Manage Channels** or **Manage Server** permission to reroll giveaways.', { emoji: emojis.warn });
    }
    const idArg = isInteraction(source) ? source.options.getString('message_id') : args[0];
    const count = isInteraction(source)
        ? source.options.getInteger('winners')
        : (args[1] ? Number.parseInt(args[1], 10) : null);

    return resolveTargetGiveaway(source, idArg, {
        filter: (g) => g.ended,
        emptyMessage: 'No ended giveaways found to reroll in this server.',
        placeholder: 'Select an ended giveaway to reroll',
        onResolved: async (g, responder, isUpdate) => {
            const res = await source.client.giveaways.reroll(g.messageId, count || g.winnerCount);
            const msg = res.ok
                ? `Rerolled giveaway **${g.prize}** (${res.winners.length} new winner${res.winners.length === 1 ? '' : 's'})!`
                : 'No participants entered that giveaway.';
            const emoji = res.ok ? emojis.check : emojis.warn;
            if (isUpdate) return responder.update({ ...views.notice(msg, { emoji }), flags: views.V2 });
            return say(responder, msg, { emoji });
        },
    });
}

module.exports = {
    category: 'giveaway',
    aliases: ['giveawayreroll'],
    data: command('greroll', 'Pick new winner(s) for an ended giveaway')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addStringOption((opt) => opt.setName('message_id').setDescription('Ended giveaway message ID').setRequired(false))
        .addIntegerOption((opt) => opt.setName('winners').setDescription('Override number of winners').setMinValue(1).setMaxValue(20).setRequired(false)),
    execute(interaction) {
        return runGReroll(interaction);
    },
    executePrefix(message, args) {
        return runGReroll(message, args);
    },
};
