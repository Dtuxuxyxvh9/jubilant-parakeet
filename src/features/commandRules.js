'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const stores = require('../core/stores');
const { isOwner } = require('../core/permissions');
const { actorOf, say } = require('../handlers/guards');

function canManageCommandRules(source) {
    const actor = actorOf(source);
    if (isOwner(actor?.id, source.client)) return true;
    return Boolean(source.member?.permissions?.has(PermissionFlagsBits.ManageGuild));
}

function resolveCommandName(client, rawName) {
    const clean = String(rawName || '').trim().replace(/^[/!.]+/, '').toLowerCase();
    if (!clean) return null;
    if (client.commands.has(clean)) return clean;
    const aliased = client.aliases?.get(clean);
    return aliased && client.commands.has(aliased) ? aliased : null;
}

function commandAutocomplete(interaction) {
    const focused = interaction.options.getFocused().trim().toLowerCase();
    const names = [...interaction.client.commands.keys()]
        .filter((name) => !stores.PROTECTED_COMMANDS.has(name))
        .sort();
    const filtered = focused ? names.filter((n) => n.includes(focused)) : names;
    return interaction.respond(filtered.slice(0, 25).map((name) => ({ name: `/${name}`, value: name })));
}

function formatDeniedReason(access) {
    if (access.reason === 'disabled_server') {
        return `Command \`${access.commandName}\` is disabled in this server.`;
    }
    if (access.reason === 'disabled_channel') {
        return `Command \`${access.commandName}\` is disabled in <#${access.channelId}>.`;
    }
    if (access.reason === 'restricted_channel') {
        const list = access.allowedChannels.slice(0, 5).map((id) => `<#${id}>`).join(', ');
        const extra = access.allowedChannels.length > 5 ? ` (+${access.allowedChannels.length - 5} more)` : '';
        return `Command \`${access.commandName}\` can only be used in ${list}${extra}.`;
    }
    return 'You cannot use that command in this channel.';
}

async function guardCommandAccess(source, commandName) {
    const guildId = source.guild?.id || source.guildId;
    const channelId = source.channel?.id || source.channelId;
    const access = stores.checkCommandAccess(guildId, channelId, commandName);
    if (access.allowed) return true;
    await say(source, formatDeniedReason(access), { emoji: emojis.cross });
    return false;
}

module.exports = {
    canManageCommandRules,
    resolveCommandName,
    commandAutocomplete,
    formatDeniedReason,
    guardCommandAccess,
};
