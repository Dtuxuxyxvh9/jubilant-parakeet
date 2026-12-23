'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { canManageGiveaways, resolveTargetGiveaway } = require('../features/giveaways');
const { isInteraction, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runGDelete(source, args = []) {
    if (!canManageGiveaways(source)) {
        return say(source, 'You need **Manage Channels** or **Manage Server** permission to delete giveaways.', { emoji: emojis.warn });
    }
    const idArg = isInteraction(source) ? source.options.getString('message_id') : args[0];

    return resolveTargetGiveaway(source, idArg, {
        filter: () => true,
        emptyMessage: 'No giveaways found to delete in this server.',
        placeholder: 'Select a giveaway to delete',
        onResolved: async (g, responder, isUpdate) => {
            const res = await source.client.giveaways.remove(g.messageId);
            const msg = res.ok ? `Deleted giveaway **${g.prize}**.` : 'Giveaway not found.';
            const emoji = res.ok ? (emojis.del || emojis.check) : emojis.warn;
            if (isUpdate) return responder.update({ ...views.notice(msg, { emoji }), flags: views.V2 });
            return say(responder, msg, { emoji });
        },
    });
}

module.exports = {
    category: 'giveaway',
    aliases: ['giveawaydelete', 'gcancel'],
    data: command('gdelete', 'Cancel and delete a giveaway')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addStringOption((opt) => opt.setName('message_id').setDescription('Giveaway message ID').setRequired(false)),
    execute(interaction) {
        return runGDelete(interaction);
    },
    executePrefix(message, args) {
        return runGDelete(message, args);
    },
};
