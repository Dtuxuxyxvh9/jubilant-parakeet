'use strict';

const { ChannelType } = require('discord.js');
const emojis = require('../emojis');
const { formatTimestamp } = require('../core/duration');
const { escapeMarkdown, truncate } = require('../core/format');
const { resolveChannel } = require('../features/resolve');
const { respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

const TYPE_NAMES = {
    [ChannelType.GuildText]: 'Text Channel',
    [ChannelType.GuildVoice]: 'Voice Channel',
    [ChannelType.GuildCategory]: 'Category',
    [ChannelType.GuildAnnouncement]: 'Announcement Channel',
    [ChannelType.AnnouncementThread]: 'Announcement Thread',
    [ChannelType.PublicThread]: 'Public Thread',
    [ChannelType.PrivateThread]: 'Private Thread',
    [ChannelType.GuildStageVoice]: 'Stage Channel',
    [ChannelType.GuildForum]: 'Forum Channel',
    [ChannelType.GuildMedia]: 'Media Channel',
};

function runChannelInfo(source, args = []) {
    const channel = resolveChannel(source, args, 'channel', { fallbackCurrent: true });
    if (!channel) return say(source, 'Could not find that channel.', { emoji: emojis.warn });

    const lines = [
        `${views.withEmoji(emojis.dot, `**Mention:** <#${channel.id}> · **ID:** \`${channel.id}\``)}`,
        `${views.withEmoji(emojis.dot, `**Type:** \`${TYPE_NAMES[channel.type] || 'Channel'}\` · **Category:** ${channel.parent ? escapeMarkdown(channel.parent.name) : 'None'}`)}`,
        `${views.withEmoji(emojis.dot, `**Position:** \`${channel.rawPosition ?? channel.position ?? 0}\` · **NSFW:** \`${channel.nsfw ? 'Yes' : 'No'}\``)}`,
    ];

    if (typeof channel.rateLimitPerUser === 'number') {
        lines.push(`${views.withEmoji(emojis.dot, `**Slowmode:** \`${channel.rateLimitPerUser ? `${channel.rateLimitPerUser}s` : 'Off'}\``)}`);
    }
    if (typeof channel.bitrate === 'number') {
        lines.push(`${views.withEmoji(emojis.volup, `**Bitrate:** \`${Math.round(channel.bitrate / 1000)} kbps\` · **User Limit:** \`${channel.userLimit || 'Unlimited'}\``)}`);
    }
    lines.push(`${views.withEmoji(emojis.duration, `**Created:** ${formatTimestamp(channel.createdTimestamp, 'R')}`)}`);

    const c = views.container();
    c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.hastag, escapeMarkdown(truncate(channel.name, 80)))}`));
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(lines.join('\n')));

    if (channel.topic) {
        c.addSeparatorComponents(views.separator());
        c.addTextDisplayComponents(views.text(`**Topic**\n${truncate(channel.topic, 800)}`));
    }

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['ci', 'cinfo'],
    data: command('channelinfo', 'Show detailed information about a channel')
        .addChannelOption((opt) => opt.setName('channel').setDescription('Channel to inspect').setRequired(false)),
    execute(interaction) {
        return runChannelInfo(interaction);
    },
    executePrefix(message, args) {
        return runChannelInfo(message, args);
    },
};
