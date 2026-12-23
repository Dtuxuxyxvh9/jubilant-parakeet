'use strict';

const crypto = require('node:crypto');
const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    MessageFlags,
    SeparatorBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
    SectionBuilder,
} = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const { TTLCache } = require('../core/cache');
const { escapeMarkdown, truncate, safeUrl } = require('../core/format');
const { formatRelativeDuration, formatTimestamp } = require('../core/duration');
const stores = require('../core/stores');
const { isInteraction, respond, say } = require('../handlers/guards');

const DEFAULT_REASON = 'AFK';
const pendingReasons = new TTLCache({ ttlMs: 5 * 60 * 1000, maxSize: 2000 });
const missedSnapshots = new TTLCache({ ttlMs: 15 * 60 * 1000, maxSize: 2000 });

const withEmoji = (emoji, text) => (emoji ? `${emoji} ${text}` : text);

function buildSetupPayload(user, reason) {
    const token = crypto.randomBytes(6).toString('hex');
    const cleanReason = String(reason || DEFAULT_REASON).trim().slice(0, 400) || DEFAULT_REASON;
    pendingReasons.set(token, { userId: user.id, reason: cleanReason });

    const c = new ContainerBuilder().setAccentColor(config.bot.color);
    const thumb = safeUrl(user.displayAvatarURL?.({ size: 256 }));
    const header = `### ${withEmoji(emojis.hide || emojis.idle, 'AFK Status Setup')}\nChoose where you want your AFK status enabled:`;
    if (thumb) {
        c.addSectionComponents(new SectionBuilder()
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(header))
            .setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb)));
    } else {
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(header));
    }

    c.addSeparatorComponents(new SeparatorBuilder());
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `${withEmoji(emojis.home || emojis.streaming, '**Global AFK**')} — Active across every server with this bot.\n`
        + `${withEmoji(emojis.catServer || emojis.dot, '**Server AFK**')} — Active only in this server.\n\n`
        + `**Reason:** ${escapeMarkdown(truncate(cleanReason, 250))}`,
    ));
    const globalBtn = new ButtonBuilder()
        .setCustomId(`afk:global:${token}`)
        .setLabel('Global AFK')
        .setStyle(ButtonStyle.Primary);
    if (emojis.home || emojis.check) globalBtn.setEmoji(emojis.home || emojis.check);

    const serverBtn = new ButtonBuilder()
        .setCustomId(`afk:server:${token}`)
        .setLabel('Server AFK')
        .setStyle(ButtonStyle.Secondary);
    if (emojis.catServer || emojis.info) serverBtn.setEmoji(emojis.catServer || emojis.info);

    const cancelBtn = new ButtonBuilder()
        .setCustomId(`afk:cancel:${token}`)
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Danger);
    if (emojis.cross) cancelBtn.setEmoji(emojis.cross);

    c.addActionRowComponents(new ActionRowBuilder().addComponents(globalBtn, serverBtn, cancelBtn));

    return {
        components: [c],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
    };
}

function buildActivatedPayload(user, scopeId, reason) {
    const scopeLabel = scopeId === 'GLOBAL' ? 'Global AFK' : 'Server AFK';
    const c = new ContainerBuilder().setAccentColor(config.bot.color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### ${withEmoji(emojis.check, `${scopeLabel} Enabled`)}\n`
            + `${withEmoji(emojis.idle, `<@${user.id}> is now AFK.`)}\n`
            + `${withEmoji(emojis.dot, `**Reason:** ${escapeMarkdown(truncate(reason, 300))}`)}\n`
            + `-# Your AFK status will clear automatically when you send a message.`,
        ));
    return {
        components: [c],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { users: [user.id], repliedUser: false },
    };
}

async function handleAfkMessage(message, { isAfkCommand = false } = {}) {
    if (!message.guild || message.author?.bot) return;

    // 1. Clear author's AFK if they speak (unless they just ran .afk / .away)
    if (!isAfkCommand) {
        const ownAfk = stores.getAfk(message.guild.id, message.author.id);
        if (ownAfk) {
            await stores.deleteAfk(ownAfk.scopeId, message.author.id);
            const missed = Array.isArray(ownAfk.missed) ? ownAfk.missed : [];
            const totalMissed = missed.reduce((sum, item) => sum + (item.count || 1), 0);
            const duration = formatRelativeDuration(Math.max(0, Date.now() - Number(ownAfk.since || Date.now())));
            const scopeLabel = ownAfk.scopeId === 'GLOBAL' ? 'Global AFK' : 'Server AFK';

            const c = new ContainerBuilder().setAccentColor(config.bot.color);
            const thumb = safeUrl(message.author.displayAvatarURL?.({ size: 256 }));
            const welcomeText = `### ${withEmoji(emojis.check, 'Welcome back!')}\n`
                + `${withEmoji(emojis.timer || emojis.duration, `**Away for:** ${duration} (${formatTimestamp(ownAfk.since, 'R')} · ${scopeLabel})`)}\n`
                + `**Reason:** ${escapeMarkdown(truncate(ownAfk.reason || DEFAULT_REASON, 250))}`;

            if (thumb) {
                c.addSectionComponents(new SectionBuilder()
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent(welcomeText))
                    .setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb)));
            } else {
                c.addTextDisplayComponents(new TextDisplayBuilder().setContent(welcomeText));
            }

            if (totalMissed > 0) {
                const snapKey = crypto.randomBytes(6).toString('hex');
                missedSnapshots.set(snapKey, { userId: message.author.id, missed });
                const missedBtn = new ButtonBuilder()
                    .setCustomId(`afk:missed:${snapKey}`)
                    .setLabel(`Missed Pings (${totalMissed})`)
                    .setStyle(ButtonStyle.Secondary);
                if (emojis.bump || emojis.info) missedBtn.setEmoji(emojis.bump || emojis.info);
                c.addActionRowComponents(new ActionRowBuilder().addComponents(missedBtn));
            }

            await message.reply({
                components: [c],
                flags: MessageFlags.IsComponentsV2,
                allowedMentions: { parse: [], repliedUser: false },
            }).catch(() => undefined);
        }
    }

    // 2. Notify if message mentions any AFK user (or replies to an AFK user)
    const targetIds = new Set();
    for (const [id, user] of message.mentions?.users || []) {
        if (!user.bot && id !== message.author.id) targetIds.add(id);
    }
    if (message.mentions?.repliedUser && !message.mentions.repliedUser.bot && message.mentions.repliedUser.id !== message.author.id) {
        targetIds.add(message.mentions.repliedUser.id);
    }

    const lines = [];
    for (const targetId of targetIds) {
        const entry = stores.getAfk(message.guild.id, targetId);
        if (!entry) continue;
        await stores.addMissedPing(entry.scopeId, targetId, {
            mentionerId: message.author.id,
            guildId: message.guild.id,
            channelId: message.channel.id,
            url: message.url,
        });
        lines.push(`${withEmoji(emojis.idle, `<@${targetId}> is currently AFK: **${escapeMarkdown(truncate(entry.reason || DEFAULT_REASON, 200))}**`)} · ${formatTimestamp(entry.since, 'R')}`);
    }

    if (lines.length) {
        const c = new ContainerBuilder().setAccentColor(config.bot.color)
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.slice(0, 5).join('\n')));
        await message.reply({
            components: [c],
            flags: MessageFlags.IsComponentsV2,
            allowedMentions: { users: [], repliedUser: false },
        }).catch(() => undefined);
    }
}

async function handleAfkInteraction(interaction) {
    const [, action, token] = interaction.customId.split(':');
    if (action === 'missed') {
        const snap = missedSnapshots.get(token);
        if (!snap) return say(interaction, 'This missed pings summary has expired.', { emoji: emojis.info });
        if (snap.userId !== interaction.user.id) {
            return say(interaction, 'Only the returning AFK user can view these missed pings.', { emoji: emojis.warn });
        }
        const lines = snap.missed.slice(0, 20).map((m, idx) => {
            const linkPart = m.url ? ` · [Jump](${m.url})` : '';
            return `\`${idx + 1}.\` <@${m.mentionerId}> — **${m.count}** ping${m.count === 1 ? '' : 's'} in <#${m.channelId}>${linkPart}`;
        });
        const c = new ContainerBuilder().setAccentColor(config.bot.color)
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${withEmoji(emojis.info, 'Missed Pings')}\n${lines.join('\n')}`,
            ));
        return interaction.reply({ components: [c], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    }

    const pending = pendingReasons.get(token);
    if (!pending) return say(interaction, 'This AFK prompt has expired. Run the AFK command again.', { emoji: emojis.warn });
    if (pending.userId !== interaction.user.id) {
        return say(interaction, 'Only the user who started this AFK setup can choose.', { emoji: emojis.warn });
    }

    pendingReasons.delete(token);
    if (action === 'cancel') {
        const c = new ContainerBuilder().setAccentColor(config.bot.color)
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(withEmoji(emojis.cross, 'AFK setup cancelled.')));
        return interaction.update({ components: [c], flags: MessageFlags.IsComponentsV2 });
    }

    const scopeId = action === 'global' ? 'GLOBAL' : interaction.guildId;
    await stores.setAfk(scopeId, interaction.user.id, pending.reason);
    return interaction.update(buildActivatedPayload(interaction.user, scopeId, pending.reason));
}

async function setAfkDirect(source, scopeType, reason) {
    const user = isInteraction(source) ? source.user : source.author;
    const scopeId = scopeType === 'global' ? 'GLOBAL' : source.guild.id;
    const cleanReason = String(reason || DEFAULT_REASON).trim().slice(0, 400) || DEFAULT_REASON;
    await stores.setAfk(scopeId, user.id, cleanReason);
    return respond(source, buildActivatedPayload(user, scopeId, cleanReason));
}

module.exports = {
    DEFAULT_REASON,
    buildSetupPayload,
    buildActivatedPayload,
    handleAfkMessage,
    handleAfkInteraction,
    setAfkDirect,
};
