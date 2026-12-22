'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { formatTimestamp } = require('../core/duration');
const { escapeMarkdown, truncate, safeUrl } = require('../core/format');
const { resolveUser } = require('../features/resolve');
const { isInteraction, respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

const KEY_PERMS = [
    [PermissionFlagsBits.Administrator, 'Administrator'],
    [PermissionFlagsBits.ManageGuild, 'Manage Server'],
    [PermissionFlagsBits.ManageChannels, 'Manage Channels'],
    [PermissionFlagsBits.ManageRoles, 'Manage Roles'],
    [PermissionFlagsBits.ManageMessages, 'Manage Messages'],
    [PermissionFlagsBits.KickMembers, 'Kick Members'],
    [PermissionFlagsBits.BanMembers, 'Ban Members'],
    [PermissionFlagsBits.ModerateMembers, 'Timeout Members'],
];

async function runUserInfo(source, args = []) {
    if (isInteraction(source) && !source.deferred && !source.replied) await source.deferReply();
    const target = await resolveUser(source, args, 'user', { allowSelf: true, allowReply: true });
    const fullUser = await source.client.users.fetch(target.id, { force: true }).catch(() => target);
    const member = await source.guild?.members?.fetch?.(target.id).catch(() => null);

    const c = views.container();
    views.headline(
        c,
        `### ${views.withEmoji(fullUser.bot ? emojis.developer : emojis.info, escapeMarkdown(truncate(fullUser.tag || fullUser.username, 80)))}\n`
        + `${views.withEmoji(emojis.dot, `**User:** <@${fullUser.id}> (\`${fullUser.id}\`)`)}\n`
        + `${views.withEmoji(emojis.duration, `**Created:** ${formatTimestamp(fullUser.createdTimestamp, 'R')} (${formatTimestamp(fullUser.createdTimestamp, 'd')})`)}`,
        safeUrl(fullUser.displayAvatarURL?.({ size: 512 })),
    );

    if (member) {
        c.addSeparatorComponents(views.separator());
        const roles = [...member.roles.cache.values()]
            .filter((r) => r.id !== source.guild.id)
            .sort((a, b) => b.position - a.position);
        const roleList = roles.slice(0, 12).map((r) => `<@&${r.id}>`).join(', ') || 'None';
        const extra = roles.length > 12 ? ` (+${roles.length - 12} more)` : '';
        const perms = KEY_PERMS.filter(([bit]) => member.permissions?.has(bit)).map(([, name]) => name);

        const lines = [
            `${views.withEmoji(emojis.wickarrow, `**Nickname:** ${member.nickname ? escapeMarkdown(member.nickname) : 'None'}`)}`,
            `${views.withEmoji(emojis.dot, `**Joined Server:** ${member.joinedTimestamp ? `${formatTimestamp(member.joinedTimestamp, 'R')} (${formatTimestamp(member.joinedTimestamp, 'd')})` : 'Unknown'}`)}`,
            `${views.withEmoji(emojis.dot, `**Highest Role:** ${member.roles.highest?.id === source.guild.id ? 'None' : `<@&${member.roles.highest.id}>`}`)}`,
            `${views.withEmoji(emojis.dot, `**Roles [${roles.length}]:** ${roleList}${extra}`)}`,
        ];
        if (member.premiumSinceTimestamp) {
            lines.push(`${views.withEmoji(emojis.vip, `**Boosting Since:** ${formatTimestamp(member.premiumSinceTimestamp, 'R')}`)}`);
        }
        if (perms.length) {
            lines.push(`${views.withEmoji(emojis.admin, `**Key Perms:** ${perms.join(', ')}`)}`);
        }
        c.addTextDisplayComponents(views.text(lines.join('\n')));
    }

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['ui', 'whois', 'user'],
    data: command('userinfo', 'Show information about a user')
        .addUserOption((opt) => opt.setName('user').setDescription('User to inspect').setRequired(false)),
    execute(interaction) {
        return runUserInfo(interaction);
    },
    executePrefix(message, args) {
        return runUserInfo(message, args);
    },
};
