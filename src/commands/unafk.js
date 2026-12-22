'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const stores = require('../core/stores');
const { isOwner } = require('../core/permissions');
const { resolveUser } = require('../features/resolve');
const { actorOf, say } = require('../handlers/guards');
const { command } = require('./_shared');

async function runUnafk(source, args = []) {
    const actor = actorOf(source);
    const target = await resolveUser(source, args, 'user', { allowSelf: true, allowReply: false });

    if (target.id !== actor.id) {
        const isMod = source.member?.permissions?.has(PermissionFlagsBits.ManageGuild)
            || source.member?.permissions?.has(PermissionFlagsBits.ModerateMembers)
            || isOwner(actor.id, source.client);
        if (!isMod) {
            return say(source, 'You need `Manage Server` or `Moderate Members` permission to clear another member\'s AFK.', { emoji: emojis.warn });
        }
    }

    const entry = stores.getAfk(source.guild.id, target.id);
    if (!entry) {
        return say(source, target.id === actor.id ? 'You are not currently AFK.' : `<@${target.id}> is not currently AFK.`, { emoji: emojis.info });
    }

    if (entry.scopeId === 'GLOBAL' && target.id !== actor.id && !isOwner(actor.id, source.client)) {
        return say(source, 'Only the user themselves or a Bot Owner can clear a Global AFK.', { emoji: emojis.warn });
    }

    await stores.deleteAfk(entry.scopeId, target.id);
    return say(
        source,
        target.id === actor.id ? 'Your AFK status has been removed.' : `Removed AFK status for <@${target.id}>.`,
        { emoji: emojis.check },
    );
}

module.exports = {
    category: 'afk',
    aliases: ['removeafk'],
    data: command('unafk', 'Clear your own AFK status or a member\'s AFK status')
        .addUserOption((opt) => opt.setName('user').setDescription('Member whose AFK to remove (mods only)').setRequired(false)),
    execute(interaction) {
        return runUnafk(interaction);
    },
    executePrefix(message, args) {
        return runUnafk(message, args);
    },
};
