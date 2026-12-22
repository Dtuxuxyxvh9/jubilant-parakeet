'use strict';

const { ChannelType, GuildVerificationLevel } = require('discord.js');
const emojis = require('../emojis');
const { formatTimestamp } = require('../core/duration');
const { escapeMarkdown, truncate, safeUrl } = require('../core/format');
const { isInteraction, respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

const VERIFICATION_LABELS = {
    [GuildVerificationLevel.None]: 'None',
    [GuildVerificationLevel.Low]: 'Low',
    [GuildVerificationLevel.Medium]: 'Medium',
    [GuildVerificationLevel.High]: 'High',
    [GuildVerificationLevel.VeryHigh]: 'Highest',
};

async function runServerInfo(source) {
    if (isInteraction(source) && !source.deferred && !source.replied) await source.deferReply();
    const guild = source.guild;
    const owner = await guild.fetchOwner?.().catch(() => null);
    const members = await guild.members?.fetch?.().catch(() => guild.members?.cache) || guild.members?.cache;

    const totalMembers = guild.memberCount || members?.size || 0;
    const bots = members?.filter ? members.filter((m) => m.user?.bot).size : 0;
    const humans = Math.max(0, totalMembers - bots);

    const channels = guild.channels?.cache;
    const textCount = channels?.filter((c) => c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement).size || 0;
    const voiceCount = channels?.filter((c) => c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice).size || 0;
    const catCount = channels?.filter((c) => c.type === ChannelType.GuildCategory).size || 0;

    const c = views.container();
    views.headline(
        c,
        `### ${views.withEmoji(emojis.info, escapeMarkdown(truncate(guild.name, 80)))}\n`
        + `${views.withEmoji(emojis.owner, `**Owner:** ${owner ? `<@${owner.id}>` : `<@${guild.ownerId}>`}`)}\n`
        + `${views.withEmoji(emojis.dot, `**ID:** \`${guild.id}\` · **Created:** ${formatTimestamp(guild.createdTimestamp, 'R')}`)}`,
        safeUrl(guild.iconURL?.({ size: 512 })),
    );
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(
        `**${views.withEmoji(emojis.wickarrow, 'Overview')}**\n`
        + `${views.withEmoji(emojis.dot, `**Members:** \`${totalMembers}\` (\`${humans}\` humans · \`${bots}\` bots)`)}\n`
        + `${views.withEmoji(emojis.dot, `**Channels:** \`${textCount}\` text · \`${voiceCount}\` voice · \`${catCount}\` categories`)}\n`
        + `${views.withEmoji(emojis.dot, `**Roles:** \`${guild.roles?.cache?.size || 0}\` · **Emojis:** \`${guild.emojis?.cache?.size || 0}\` · **Stickers:** \`${guild.stickers?.cache?.size || 0}\``)}\n`
        + `${views.withEmoji(emojis.vip, `**Boosts:** \`${guild.premiumSubscriptionCount || 0}\` (Level \`${guild.premiumTier || 0}\`)`)}\n`
        + `${views.withEmoji(emojis.admin, `**Verification:** \`${VERIFICATION_LABELS[guild.verificationLevel] || 'Unknown'}\``)}`
        + (guild.vanityURLCode ? `\n${views.withEmoji(emojis.streaming, `**Vanity URL:** discord.gg/${guild.vanityURLCode}`)}` : ''),
    ));

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['si', 'guildinfo', 'guild'],
    data: command('serverinfo', 'Show detailed information about this server'),
    execute(interaction) {
        return runServerInfo(interaction);
    },
    executePrefix(message) {
        return runServerInfo(message);
    },
};
