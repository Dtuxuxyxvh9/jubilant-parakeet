'use strict';

const { ChannelType } = require('discord.js');
const emojis = require('../emojis');
const { formatTimestamp } = require('../core/duration');
const { escapeMarkdown, truncate } = require('../core/format');
const { resolveChannel } = require('../features/resolve');
const { respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function runVcInfo(source, args = []) {
    const picked = (args.length || source.options?.getChannel?.('channel'))
        ? resolveChannel(source, args, 'channel', { fallbackCurrent: false })
        : source.member?.voice?.channel;

    const vc = picked || source.member?.voice?.channel;
    if (!vc || ![ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(vc.type)) {
        return say(source, 'Join a voice channel or specify a valid voice/stage channel.', { emoji: emojis.warn });
    }

    const members = [...(vc.members?.values() || [])];
    const bots = members.filter((m) => m.user?.bot).length;
    const humans = members.length - bots;
    const limit = vc.userLimit ? `${members.length}/${vc.userLimit}` : `${members.length} (Unlimited)`;
    const player = source.client.music?.getQueue(source.guild.id);
    const botInThisVc = player && player.voiceId === vc.id;

    const c = views.container();
    c.addTextDisplayComponents(views.text(
        `### ${views.withEmoji(emojis.volup, escapeMarkdown(truncate(vc.name, 80)))}\n`
        + `${views.withEmoji(emojis.dot, `**Channel:** <#${vc.id}> · **ID:** \`${vc.id}\``)}\n`
        + `${views.withEmoji(emojis.dot, `**Type:** \`${vc.type === ChannelType.GuildStageVoice ? 'Stage' : 'Voice'}\` · **Bitrate:** \`${Math.round(vc.bitrate / 1000)} kbps\``)}\n`
        + `${views.withEmoji(emojis.dot, `**Members:** \`${limit}\` (\`${humans}\` humans · \`${bots}\` bots)`)}`
        + `${vc.rtcRegion ? `\n${views.withEmoji(emojis.dot, `**Region:** \`${vc.rtcRegion}\``)}` : ''}`
        + `\n${views.withEmoji(emojis.duration, `**Created:** ${formatTimestamp(vc.createdTimestamp, 'R')}`)}`,
    ));

    if (botInThisVc && player.queue?.current) {
        c.addSeparatorComponents(views.separator());
        c.addTextDisplayComponents(views.text(
            `${views.withEmoji(emojis.play, `**Now Playing:** ${escapeMarkdown(truncate(player.queue.current.title, 70))}`)}`,
        ));
    }

    if (members.length) {
        c.addSeparatorComponents(views.separator());
        const list = members.slice(0, 15).map((m) => {
            const flags = [
                m.voice?.serverMute || m.voice?.selfMute ? 'Muted' : null,
                m.voice?.serverDeaf || m.voice?.selfDeaf ? 'Deaf' : null,
                m.voice?.streaming ? 'Live' : null,
            ].filter(Boolean);
            return `${views.withEmoji(emojis.dot, `<@${m.id}>`)}${flags.length ? ` (${flags.join(', ')})` : ''}`;
        });
        const extra = members.length > 15 ? `\n-# +${members.length - 15} more members` : '';
        c.addTextDisplayComponents(views.text(`**Connected Members**\n${list.join('\n')}${extra}`));
    }

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['vci', 'voiceinfo'],
    data: command('vcinfo', 'Show detailed information about a voice channel')
        .addChannelOption((opt) => opt
            .setName('channel')
            .setDescription('Voice channel to inspect (defaults to your current VC)')
            .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
            .setRequired(false)),
    execute(interaction) {
        return runVcInfo(interaction);
    },
    executePrefix(message, args) {
        return runVcInfo(message, args);
    },
};
