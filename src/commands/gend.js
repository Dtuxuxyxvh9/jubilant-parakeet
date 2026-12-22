'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { canManageGiveaways, resolveTargetGiveaway } = require('../features/giveaways');
const { isInteraction, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runGEnd(source, args = []) {
    if (!canManageGiveaways(source)) {
        return say(source, 'You need **Manage Channels** or **Manage Server** permission to end giveaways.', { emoji: emojis.warn });
    }
    const idArg = isInteraction(source) ? source.options.getString('message_id') : args[0];

    return resolveTargetGiveaway(source, idArg, {
        filter: (g) => !g.ended,
        emptyMessage: 'No active giveaways found in this server.',
        placeholder: 'Select a giveaway to end',
        onResolved: async (g, responder, isUpdate) => {
            const res = await source.client.giveaways.end(g.messageId);
            const msg = res.ok ? `Ended giveaway **${g.prize}**!` : 'That giveaway could not be ended.';
            const emoji = res.ok ? emojis.check : emojis.warn;
            if (isUpdate) return responder.update({ ...views.notice(msg, { emoji }), flags: views.V2 });
            return say(responder, msg, { emoji });
        },
    });
}

module.exports = {
    category: 'giveaway',
    aliases: ['giveawayend', 'gstop'],
    data: command('gend', 'End an active giveaway early')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addStringOption((opt) => opt.setName('message_id').setDescription('Giveaway message ID (optional if only one active)').setRequired(false)),
    execute(interaction) {
        return runGEnd(interaction);
    },
    executePrefix(message, args) {
        return runGEnd(message, args);
    },
};
