'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { formatTimestamp } = require('../core/duration');
const { escapeMarkdown, truncate } = require('../core/format');
const { resolveRole } = require('../features/resolve');
const { respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

const KEY_PERMS = [
    [PermissionFlagsBits.Administrator, 'Administrator'],
    [PermissionFlagsBits.ManageGuild, 'Manage Server'],
    [PermissionFlagsBits.ManageRoles, 'Manage Roles'],
    [PermissionFlagsBits.ManageChannels, 'Manage Channels'],
    [PermissionFlagsBits.ManageMessages, 'Manage Messages'],
    [PermissionFlagsBits.KickMembers, 'Kick'],
    [PermissionFlagsBits.BanMembers, 'Ban'],
    [PermissionFlagsBits.MentionEveryone, 'Mention Everyone'],
];

function runRoleInfo(source, args = []) {
    const role = resolveRole(source, args, 'role');
    if (!role) return say(source, 'Provide a valid role, role ID, or role name.', { emoji: emojis.warn });

    const perms = KEY_PERMS.filter(([bit]) => role.permissions?.has(bit)).map(([, label]) => label);
    const colorHex = role.hexColor === '#000000' ? 'Default' : role.hexColor;
    const accent = role.color || undefined;

    const c = views.container(accent);
    c.addTextDisplayComponents(views.text(
        `### ${views.withEmoji(emojis.catMod, escapeMarkdown(truncate(role.name, 80)))}\n`
        + `**Mention:** <@&${role.id}> · **ID:** \`${role.id}\``,
    ));
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(
        `${views.withEmoji(emojis.statsMembership, `**Members:** \`${role.members?.size || 0}\` · **Color:** \`${colorHex}\` · **Position:** \`${role.position}\``)}\n`
        + `> **Hoisted:** \`${role.hoist ? 'Yes' : 'No'}\` · **Mentionable:** \`${role.mentionable ? 'Yes' : 'No'}\` · **Managed:** \`${role.managed ? 'Yes' : 'No'}\`\n`
        + `${views.withEmoji(emojis.birthday, `**Created:** ${formatTimestamp(role.createdTimestamp, 'R')}`)}`
        + (perms.length ? `\n${views.withEmoji(emojis.catSecurity, `**Key Perms:** ${perms.join(', ')}`)}` : ''),
    ));

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['ri', 'role'],
    data: command('roleinfo', 'Show detailed information about a server role')
        .addRoleOption((opt) => opt.setName('role').setDescription('Role to inspect').setRequired(true)),
    execute(interaction) {
        return runRoleInfo(interaction);
    },
    executePrefix(message, args) {
        return runRoleInfo(message, args);
    },
};
