'use strict';

const { PermissionFlagsBits, MessageFlags, RESTJSONErrorCodes, ChannelType } = require('discord.js');
const emojis = require('../emojis');
const views = require('../ui/views');

const TEXT_CHANNEL_TYPES = new Set([
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.GuildVoice,
    ChannelType.GuildStageVoice,
    ChannelType.PublicThread,
    ChannelType.PrivateThread,
    ChannelType.AnnouncementThread,
]);

function isInteraction(source) {
    return Boolean(source && (
        typeof source.isChatInputCommand === 'function'
        || typeof source.isButton === 'function'
        || typeof source.isStringSelectMenu === 'function'
        || typeof source.isModalSubmit === 'function'
    ));
}

function actorOf(source) {
    return source?.user || source?.author || null;
}

/**
 * Check that the user may control music: in a voice channel, and in the bot's channel if connected.
 */
function checkVoice(source, manager, t, { requireQueue = true, join = false } = {}) {
    const guild = source.guild;
    const channel = source.member?.voice?.channel;
    if (!channel) return { error: t('commands.play.voice_channel_required'), emoji: emojis.warn };

    const queue = manager.getQueue(guild.id);
    const botChannelId = guild.members.me?.voice?.channelId || queue?.voiceId;
    if (botChannelId && botChannelId !== channel.id) {
        return { error: t('commands.play.same_channel_required'), emoji: emojis.warn };
    }

    if (requireQueue && (!queue || !queue.queue?.current)) {
        return { error: t('commands.nowplaying.no_track'), emoji: emojis.info };
    }

    if (join && !botChannelId) {
        const permissions = channel.permissionsFor(guild.members.me);
        if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
            return { error: t('commands.play.no_permissions'), emoji: emojis.warn };
        }
        if (channel.full && !permissions.has(PermissionFlagsBits.MoveMembers)) {
            return { error: t('ui.voice_full'), emoji: emojis.warn };
        }
    }
    return { channel, queue };
}

function panelChannel(source) {
    const channel = source.channel;
    if (!channel?.isTextBased() || !TEXT_CHANNEL_TYPES.has(channel.type)) return undefined;
    const permissions = channel.permissionsFor?.(source.guild.members.me);
    if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) return undefined;
    if (channel.isThread?.() && !permissions.has(PermissionFlagsBits.SendMessagesInThreads)) return undefined;
    return channel;
}

const IGNORED_CODES = new Set([RESTJSONErrorCodes.UnknownInteraction, RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged]);

async function respond(source, payload) {
    if (!isInteraction(source)) {
        const { flags, ...rest } = payload;
        const messageFlags = flags ? (flags & ~MessageFlags.Ephemeral) : undefined;
        const cleanPayload = { ...rest, ...(messageFlags ? { flags: messageFlags } : {}) };
        try {
            return await source.reply(cleanPayload);
        } catch {
            return source.channel?.send(cleanPayload).catch(() => null);
        }
    }

    try {
        if (source.deferred && !source.replied) {
            const { flags, ...rest } = payload;
            return await source.editReply({ ...rest, flags: flags & MessageFlags.IsComponentsV2 ? MessageFlags.IsComponentsV2 : undefined });
        }
        if (source.replied) return await source.followUp(payload);
        return await source.reply(payload);
    } catch (error) {
        if (IGNORED_CODES.has(error.code)) return null;
        throw error;
    }
}

const say = (source, message, options) => respond(source, views.notice(message, options));

module.exports = { isInteraction, actorOf, checkVoice, panelChannel, respond, say, IGNORED_CODES };
