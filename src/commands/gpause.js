'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { canManageGiveaways, resolveTargetGiveaway } = require('../features/giveaways');
const { isInteraction, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runGPause(source, args = []) {
    if (!canManageGiveaways(source)) {
        return say(source, 'You need **Manage Channels** or **Manage Server** permission to pause giveaways.', { emoji: emojis.warn });
    }
    const idArg = isInteraction(source) ? source.options.getString('message_id') : args[0];

    return resolveTargetGiveaway(source, idArg, {
        filter: (g) => !g.ended && !g.paused,
        emptyMessage: 'No running (unpaused) giveaways found in this server.',
        placeholder: 'Select a giveaway to pause',
        onResolved: async (g, responder, isUpdate) => {
            const res = await source.client.giveaways.pause(g.messageId);
            const msg = res.ok ? `Paused giveaway **${g.prize}**.` : 'Could not pause that giveaway.';
            const emoji = res.ok ? emojis.pause : emojis.warn;
            if (isUpdate) return responder.update({ ...views.notice(msg, { emoji }), flags: views.V2 });
            return say(responder, msg, { emoji });
        },
    });
}

module.exports = {
    category: 'giveaway',
    aliases: ['giveawaypause'],
    data: command('gpause', 'Pause an active giveaway countdown')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addStringOption((opt) => opt.setName('message_id').setDescription('Giveaway message ID').setRequired(false)),
    execute(interaction) {
        return runGPause(interaction);
    },
    executePrefix(message, args) {
        return runGPause(message, args);
    },
};
