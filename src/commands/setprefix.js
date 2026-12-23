'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { isOwner } = require('../core/permissions');
const stores = require('../core/stores');
const { command } = require('./_shared');
const { actorOf, say } = require('../handlers/guards');

async function updatePrefix(source, { t }, newPrefix) {
    if (!newPrefix) {
        return say(source, `Current prefix: \`${stores.guildPrefix(source.guild.id)}\``, { emoji: emojis.helpPrefix || emojis.info });
    }
    if (newPrefix.length > 5) {
        return say(source, 'Prefix cannot be longer than 5 characters.', { emoji: emojis.warn });
    }
    if (/\s/.test(newPrefix)) {
        return say(source, 'Prefix cannot contain spaces.', { emoji: emojis.warn });
    }
    await stores.setGuildPrefix(source.guild.id, newPrefix);
    return say(source, `Server prefix updated to \`${newPrefix}\`.`, { emoji: emojis.edit || emojis.check });
}

module.exports = {
    category: 'settings',
    aliases: ['prefix'],
    data: command('setprefix', 'Change the prefix for text commands in this server')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addStringOption((option) => option.setName('prefix').setDescription('New prefix (1-5 characters)').setRequired(true).setMinLength(1).setMaxLength(5)),

    execute(interaction, ctx) {
        return updatePrefix(interaction, ctx, interaction.options.getString('prefix', true).trim());
    },

    executePrefix(message, args, ctx) {
        if (!args[0]) return updatePrefix(message, ctx, null);
        const userId = actorOf(message)?.id;
        const owner = isOwner(userId, message.client);
        if (!owner && !message.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
            return say(message, ctx.t('commands.language.permission_required_button'), { emoji: emojis.warn });
        }
        return updatePrefix(message, ctx, args[0].trim());
    },
};
