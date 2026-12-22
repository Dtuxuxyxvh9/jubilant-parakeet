'use strict';

const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    ComponentType,
    EmbedBuilder,
    ModalBuilder,
    PermissionFlagsBits,
    TextInputBuilder,
    TextInputStyle,
} = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const { isOwner } = require('../core/permissions');
const { safeUrl, truncate } = require('../core/format');
const { resolveChannel, extractId } = require('../features/resolve');
const { actorOf, isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function checkBroadcastPerms(guild, member, targetChannel, ownerBypass, asEmbed) {
    if (!targetChannel?.isTextBased?.()) return 'Target channel must be a text channel.';
    const userPerms = targetChannel.permissionsFor(member);
    if (!ownerBypass && !userPerms?.has(PermissionFlagsBits.SendMessages)) {
        return `You do not have permission to send messages in <#${targetChannel.id}>.`;
    }
    const botPerms = targetChannel.permissionsFor(guild.members.me);
    if (!botPerms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
        return `I need **View Channel** and **Send Messages** permissions in <#${targetChannel.id}>.`;
    }
    if (asEmbed && !botPerms.has(PermissionFlagsBits.EmbedLinks)) {
        return `I need **Embed Links** permission in <#${targetChannel.id}> to send an embed.`;
    }
    return null;
}

async function deliverBroadcast({ targetChannel, text, title, imageUrl, asEmbed, canMentionAll }) {
    const parse = canMentionAll ? ['everyone', 'roles', 'users'] : ['users'];
    if (asEmbed) {
        const embed = new EmbedBuilder().setColor(config.bot.color).setTimestamp();
        if (title) embed.setTitle(truncate(title, 256));
        if (text) embed.setDescription(truncate(text, 4000));
        if (safeUrl(imageUrl)) embed.setImage(safeUrl(imageUrl));
        return targetChannel.send({ embeds: [embed], allowedMentions: { parse } });
    }
    return targetChannel.send({ content: truncate(text, 2000), allowedMentions: { parse } });
}

async function runBroadcast(source, args = []) {
    const actor = actorOf(source);
    const ownerBypass = isOwner(actor.id, source.client);
    if (!ownerBypass && !source.member?.permissions?.has(PermissionFlagsBits.ManageMessages)) {
        return say(source, 'You need **Manage Messages** permission to use broadcast.', { emoji: emojis.warn });
    }

    let targetChannel = source.channel;
    let body = '';
    let title = '';
    let imageUrl = '';
    let asEmbed = false;

    if (isInteraction(source)) {
        targetChannel = source.options.getChannel('channel') || source.channel;
        body = source.options.getString('message') || '';
        title = source.options.getString('title') || '';
        imageUrl = source.options.getString('image') || '';
        asEmbed = Boolean(source.options.getBoolean('embed') || title || imageUrl);
    } else {
        let rest = [...args];
        if (rest[0] && extractId(rest[0])) {
            const resolved = resolveChannel(source, [rest[0]], 'channel', { fallbackCurrent: false });
            if (resolved) {
                targetChannel = resolved;
                rest = rest.slice(1);
            }
        }
        body = rest.join(' ').trim();
    }

    const permErr = checkBroadcastPerms(source.guild, source.member, targetChannel, ownerBypass, asEmbed);
    if (permErr) return say(source, permErr, { emoji: emojis.cross });

    const canMentionAll = ownerBypass || Boolean(targetChannel.permissionsFor(source.member)?.has(PermissionFlagsBits.MentionEveryone));

    if (body) {
        if (imageUrl && !safeUrl(imageUrl)) {
            return say(source, 'Image URL must start with `http://` or `https://`.', { emoji: emojis.warn });
        }
        const sent = await deliverBroadcast({ targetChannel, text: body, title, imageUrl, asEmbed, canMentionAll });
        const jump = sent?.url ? ` [Jump to Message](${sent.url})` : '';
        return say(source, `Broadcast sent to <#${targetChannel.id}>.${jump}`, { emoji: emojis.check });
    }

    // Interactive composer when no message body provided
    const suffix = `${actor.id}_${Date.now()}`;
    const plainBtn = views.button(`bcast_plain_${suffix}`, 'Plain Text', ButtonStyle.Primary, emojis.arrowright);
    const embedBtn = views.button(`bcast_embed_${suffix}`, 'Embed', ButtonStyle.Secondary, emojis.info);
    const cancelBtn = views.button(`bcast_cancel_${suffix}`, 'Cancel', ButtonStyle.Danger, emojis.cross);

    const c = views.container();
    c.addTextDisplayComponents(views.text(
        `### ${views.withEmoji(emojis.streaming, 'Broadcast Composer')}\n`
        + `${views.withEmoji(emojis.dot, `Target Channel: <#${targetChannel.id}>`)}\n`
        + 'Choose whether to compose a plain message or a rich embed.',
    ));
    c.addActionRowComponents(views.row(plainBtn, embedBtn, cancelBtn));

    const promptPayload = { components: [c], flags: views.EPHEMERAL_V2, allowedMentions: { parse: [] } };
    const promptMsg = isInteraction(source)
        ? await source.reply({ ...promptPayload, withResponse: true }).then((r) => r.resource?.message || source.fetchReply())
        : await respond(source, { ...promptPayload, flags: views.V2 });

    if (!promptMsg?.createMessageComponentCollector) return null;

    const collector = promptMsg.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: 120_000,
    });

    collector.on('collect', async (btn) => {
        if (btn.user.id !== actor.id) {
            return say(btn, 'Only the command author can use this composer.', { emoji: emojis.warn });
        }
        if (btn.customId === `bcast_cancel_${suffix}`) {
            collector.stop('cancelled');
            return btn.update({ ...views.notice('Broadcast cancelled.', { emoji: emojis.cross }), flags: views.V2 });
        }

        const useEmbed = btn.customId === `bcast_embed_${suffix}`;
        const modalId = `bcast_modal_${suffix}_${useEmbed ? 'e' : 'p'}`;
        const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle(useEmbed ? 'Send Embed Broadcast' : 'Send Plain Broadcast');

        if (useEmbed) {
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('b_title').setLabel('Title (optional)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(256),
            ));
        }
        modal.addComponents(new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('b_body').setLabel('Message').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(useEmbed ? 4000 : 2000),
        ));
        if (useEmbed) {
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('b_image').setLabel('Image URL (optional)').setStyle(TextInputStyle.Short).setRequired(false),
            ));
        }

        await btn.showModal(modal);
        try {
            const sub = await btn.awaitModalSubmit({ time: 300_000, filter: (i) => i.customId === modalId && i.user.id === actor.id });
            const modalBody = sub.fields.getTextInputValue('b_body').trim();
            const modalTitle = useEmbed ? sub.fields.getTextInputValue('b_title').trim() : '';
            const modalImg = useEmbed ? sub.fields.getTextInputValue('b_image').trim() : '';
            if (modalImg && !safeUrl(modalImg)) {
                return say(sub, 'Image URL must start with `http://` or `https://`.', { emoji: emojis.warn });
            }
            const liveErr = checkBroadcastPerms(source.guild, source.member, targetChannel, ownerBypass, useEmbed);
            if (liveErr) return say(sub, liveErr, { emoji: emojis.cross });

            const sent = await deliverBroadcast({
                targetChannel,
                text: modalBody,
                title: modalTitle,
                imageUrl: modalImg,
                asEmbed: useEmbed,
                canMentionAll,
            });
            collector.stop('sent');
            const jump = sent?.url ? `\n[Jump to Message](${sent.url})` : '';
            return sub.update({ ...views.notice(`Broadcast delivered to <#${targetChannel.id}>.${jump}`, { emoji: emojis.check }), flags: views.V2 });
        } catch {
            // Timed out or dismissed
        }
        return null;
    });
    return null;
}

module.exports = {
    category: 'utility',
    aliases: ['announce', 'bcast'],
    data: command('broadcast', 'Send an announcement message or embed to a channel')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
        .addChannelOption((opt) => opt
            .setName('channel')
            .setDescription('Target channel (defaults to current)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread, ChannelType.PrivateThread)
            .setRequired(false))
        .addStringOption((opt) => opt.setName('message').setDescription('Message body (omit to open composer)').setRequired(false))
        .addBooleanOption((opt) => opt.setName('embed').setDescription('Send as an embed').setRequired(false))
        .addStringOption((opt) => opt.setName('title').setDescription('Optional embed title').setRequired(false))
        .addStringOption((opt) => opt.setName('image').setDescription('Optional embed image URL').setRequired(false)),
    execute(interaction) {
        return runBroadcast(interaction);
    },
    executePrefix(message, args) {
        return runBroadcast(message, args);
    },
};
