'use strict';

const emojis = require('../emojis');
const { formatTimestamp, formatRelativeDuration } = require('../core/duration');
const { escapeMarkdown, truncate, safeUrl } = require('../core/format');
const { resolveMember } = require('../features/resolve');
const { isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runJoinedAt(source, args = []) {
    if (isInteraction(source) && !source.deferred && !source.replied) await source.deferReply();
    const member = await resolveMember(source, args, 'user', { allowSelf: true, allowReply: true });
    if (!member) return say(source, 'Could not find that member in this server.', { emoji: emojis.warn });

    const allMembers = await source.guild.members?.fetch?.().catch(() => source.guild.members?.cache) || source.guild.members?.cache;
    const sorted = [...(allMembers?.values() || [])]
        .filter((m) => m.joinedTimestamp)
        .sort((a, b) => a.joinedTimestamp - b.joinedTimestamp);
    const pos = sorted.findIndex((m) => m.id === member.id);
    const positionText = pos >= 0 ? `#${pos + 1} of ${sorted.length}` : 'Unknown';

    const joinedMs = member.joinedTimestamp;
    const c = views.container();
    views.headline(
        c,
        `### ${views.withEmoji(emojis.duration, escapeMarkdown(truncate(member.user.tag || member.user.username, 80)))}\n`
        + `${views.withEmoji(emojis.dot, `**Joined Server:** ${joinedMs ? `${formatTimestamp(joinedMs, 'F')} (${formatTimestamp(joinedMs, 'R')})` : 'Unknown'}`)}\n`
        + `${views.withEmoji(emojis.dot, `**Time in Server:** ${joinedMs ? `\`${formatRelativeDuration(Date.now() - joinedMs)}\`` : 'Unknown'}`)}\n`
        + `${views.withEmoji(emojis.dot, `**Join Position:** \`${positionText}\``)}\n`
        + `${views.withEmoji(emojis.dot, `**Account Created:** ${formatTimestamp(member.user.createdTimestamp, 'R')}`)}`,
        safeUrl(member.displayAvatarURL?.({ size: 256 })),
    );

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['joinedat', 'joined'],
    data: command('joined-at', 'Check when a member joined this server')
        .addUserOption((opt) => opt.setName('user').setDescription('Member to check').setRequired(false)),
    execute(interaction) {
        return runJoinedAt(interaction);
    },
    executePrefix(message, args) {
        return runJoinedAt(message, args);
    },
};
