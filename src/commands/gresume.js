'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { canManageGiveaways, resolveTargetGiveaway } = require('../features/giveaways');
const { isInteraction, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runGResume(source, args = []) {
    if (!canManageGiveaways(source)) {
        return say(source, 'You need **Manage Channels** or **Manage Server** permission to resume giveaways.', { emoji: emojis.warn });
    }
    const idArg = isInteraction(source) ? source.options.getString('message_id') : args[0];

    return resolveTargetGiveaway(source, idArg, {
        filter: (g) => !g.ended && g.paused,
        emptyMessage: 'No paused giveaways found in this server.',
        placeholder: 'Select a paused giveaway to resume',
        onResolved: async (g, responder, isUpdate) => {
            const res = await source.client.giveaways.resume(g.messageId);
            const msg = res.ok ? `Resumed giveaway **${g.prize}**.` : 'Could not resume that giveaway.';
            const emoji = res.ok ? emojis.play : emojis.warn;
            if (isUpdate) return responder.update({ ...views.notice(msg, { emoji }), flags: views.V2 });
            return say(responder, msg, { emoji });
        },
    });
}

module.exports = {
    category: 'giveaway',
    aliases: ['giveawayresume'],
    data: command('gresume', 'Resume a paused giveaway')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addStringOption((opt) => opt.setName('message_id').setDescription('Giveaway message ID').setRequired(false)),
    execute(interaction) {
        return runGResume(interaction);
    },
    executePrefix(message, args) {
        return runGResume(message, args);
    },
};
