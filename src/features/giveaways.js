'use strict';

const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
    ContainerBuilder,
    MessageFlags,
    PermissionFlagsBits,
    SeparatorBuilder,
    StringSelectMenuBuilder,
    TextDisplayBuilder,
} = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const { escapeMarkdown, truncate } = require('../core/format');
const { formatTimestamp } = require('../core/duration');
const { isOwner } = require('../core/permissions');
const stores = require('../core/stores');
const { actorOf, isInteraction, respond, say } = require('../handlers/guards');
const log = require('../core/logger').createLogger('giveaways');

const withEmoji = (emoji, text) => (emoji ? `${emoji} ${text}` : text);

function pickWinners(participants, count, hostId) {
    if (!Array.isArray(participants) || !participants.length) return [];
    const nonHost = participants.filter((id) => id !== hostId);
    const pool = nonHost.length ? [...nonHost] : [...participants];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.max(1, count));
}

function buildGiveawayPayload(g) {
    const c = new ContainerBuilder().setAccentColor(config.bot.color);
    const prize = escapeMarkdown(truncate(g.prize || 'Giveaway', 150));
    const count = (g.participants || []).length;

    let heading;
    if (g.ended) heading = `### ${withEmoji(emojis.gwy, 'Giveaway Ended')}`;
    else if (g.paused) heading = `### ${withEmoji(emojis.pause, 'Giveaway Paused')}`;
    else heading = `### ${withEmoji(emojis.gwy, 'Giveaway Started')}`;

    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(heading));
    c.addSeparatorComponents(new SeparatorBuilder());

    const lines = [
        `${withEmoji(emojis.catEconomy || emojis.gwy, `**Prize:** ${prize}`)}`,
        `${withEmoji(emojis.statsMembership || emojis.dot, `**Host:** <@${g.hostId}>`)}`,
        `${withEmoji(emojis.counter || emojis.dot, `**Winners:** \`${g.winnerCount}\` · **Entries:** \`${count}\``)}`,
    ];

    if (g.requiredRoleId) {
        lines.push(`${withEmoji(emojis.catSecurity || emojis.admin, `**Required Role:** <@&${g.requiredRoleId}>`)}`);
    }

    if (g.ended) {
        const winText = g.winners?.length ? g.winners.map((id) => `<@${id}>`).join(', ') : 'No valid entries.';
        lines.push(`${withEmoji(emojis.claim || emojis.vip, `**Winners:** ${winText}`)}`);
    } else if (g.paused) {
        lines.push(`${withEmoji(emojis.pause, '**Status:** Paused by staff')}`);
    } else {
        lines.push(`${withEmoji(emojis.timer || emojis.duration, `**Ends:** ${formatTimestamp(g.endTime, 'R')} (${formatTimestamp(g.endTime, 'f')})`)}`);
    }

    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));

    if (!g.ended) {
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# Click **Enter Giveaway** below${emojis.gwy ? ` or react with ${emojis.gwy}` : ''} to participate!`));
        const joinBtn = new ButtonBuilder()
            .setCustomId(`gwy:join:${g.messageId || 'pending'}`)
            .setLabel(g.paused ? `Paused (${count})` : `Enter Giveaway (${count})`)
            .setStyle(ButtonStyle.Primary)
            .setDisabled(Boolean(g.paused));
        if (emojis.gwy) joinBtn.setEmoji(emojis.gwy);
        c.addActionRowComponents(new ActionRowBuilder().addComponents(joinBtn));
    }

    return {
        components: [c],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
    };
}

class GiveawayManager {
    constructor(client) {
        this.client = client;
        this.timer = null;
        this.processing = new Set();
    }

    startLoop() {
        if (this.timer) return;
        this.timer = setInterval(() => {
            this.tick().catch((err) => log.warn('Giveaway tick error:', err.message));
        }, 5000);
        this.timer.unref?.();
    }

    stop() {
        if (!this.timer) return;
        clearInterval(this.timer);
        this.timer = null;
    }

    async create({ channel, hostId, prize, winnerCount, durationMs, requiredRoleId = null }) {
        const endTime = Date.now() + durationMs;
        const draft = {
            messageId: 'pending',
            guildId: channel.guildId || channel.guild?.id,
            channelId: channel.id,
            hostId: String(hostId),
            prize: String(prize).trim().slice(0, 200),
            winnerCount: Math.max(1, Math.min(50, Number(winnerCount) || 1)),
            requiredRoleId: requiredRoleId || null,
            endTime,
            remainingMs: null,
            paused: false,
            participants: [],
            winners: [],
            ended: false,
            createdAt: Date.now(),
        };

        const msg = await channel.send(buildGiveawayPayload(draft));
        const record = { ...draft, messageId: msg.id };
        await stores.setGiveaway(record);
        await msg.edit(buildGiveawayPayload(record)).catch(() => undefined);
        if (emojis.gwy) await msg.react(emojis.gwy).catch(() => undefined);
        return { record, message: msg };
    }

    async addParticipant(messageId, userId, member = null) {
        const g = stores.getGiveaway(messageId);
        if (!g || g.ended) return { ok: false, reason: 'ended' };
        if (g.paused) return { ok: false, reason: 'paused' };
        if (g.requiredRoleId && member && !member.roles?.cache?.has(g.requiredRoleId)) {
            return { ok: false, reason: 'missing_role', requiredRoleId: g.requiredRoleId };
        }
        const participants = Array.isArray(g.participants) ? [...g.participants] : [];
        if (participants.includes(userId)) {
            const next = participants.filter((id) => id !== userId);
            const updated = { ...g, participants: next };
            await stores.setGiveaway(updated);
            return { ok: true, joined: false, record: updated };
        }
        participants.push(userId);
        const updated = { ...g, participants };
        await stores.setGiveaway(updated);
        return { ok: true, joined: true, record: updated };
    }

    async addReactionEntry(reaction, user) {
        if (!user || user.bot || !reaction.message?.guild) return;
        const g = stores.getGiveaway(reaction.message.id);
        if (!g || g.ended || g.paused) return;
        if (g.requiredRoleId) {
            const member = await reaction.message.guild.members.fetch(user.id).catch(() => null);
            if (!member?.roles?.cache?.has(g.requiredRoleId)) {
                await reaction.users.remove(user.id).catch(() => undefined);
                return;
            }
        }
        const participants = Array.isArray(g.participants) ? [...g.participants] : [];
        if (participants.includes(user.id)) return;
        participants.push(user.id);
        const updated = { ...g, participants };
        await stores.setGiveaway(updated);
        await reaction.message.edit(buildGiveawayPayload(updated)).catch(() => undefined);
    }

    async handleJoinButton(interaction) {
        const messageId = interaction.customId.split(':')[2] || interaction.message?.id;
        const res = await this.addParticipant(messageId, interaction.user.id, interaction.member);
        if (!res.ok) {
            const msg = res.reason === 'paused'
                ? 'This giveaway is currently paused.'
                : res.reason === 'missing_role'
                    ? `You need the <@&${res.requiredRoleId}> role to enter this giveaway.`
                    : 'This giveaway has already ended.';
            return say(interaction, msg, { emoji: emojis.warn });
        }

        await interaction.message.edit(buildGiveawayPayload(res.record)).catch(() => undefined);
        const msg = res.joined
            ? 'You entered the giveaway! Good luck!'
            : 'You left the giveaway.';
        return say(interaction, msg, { emoji: res.joined ? emojis.check : emojis.info });
    }

    async fetchMessage(g) {
        const guild = this.client.guilds.cache.get(g.guildId);
        const channel = guild ? await guild.channels.fetch(g.channelId).catch(() => null) : null;
        if (!channel?.isTextBased?.()) return { channel: null, message: null };
        const message = await channel.messages.fetch(g.messageId).catch(() => null);
        return { channel, message };
    }

    async end(messageId) {
        if (this.processing.has(messageId)) return { ok: false, reason: 'busy' };
        this.processing.add(messageId);
        try {
            const g = stores.getGiveaway(messageId);
            if (!g) return { ok: false, reason: 'not_found' };
            if (g.ended) return { ok: false, reason: 'already_ended' };

            const winners = pickWinners(g.participants || [], g.winnerCount, g.hostId);
            const endedRecord = { ...g, ended: true, paused: false, endedAt: Date.now(), winners };
            await stores.setGiveaway(endedRecord);

            const { channel, message } = await this.fetchMessage(endedRecord);
            if (message) {
                await message.edit(buildGiveawayPayload(endedRecord)).catch(() => undefined);
                await message.reactions.removeAll().catch(() => undefined);
            }
            if (channel) {
                const text = winners.length
                    ? `${withEmoji(emojis.gwy, `Congratulations ${winners.map((w) => `<@${w}>`).join(', ')}! You won **${escapeMarkdown(endedRecord.prize)}** hosted by <@${endedRecord.hostId}>!`)}`
                    : `${withEmoji(emojis.info, `The giveaway for **${escapeMarkdown(endedRecord.prize)}** ended with no participants.`)}`;
                const c = new ContainerBuilder().setAccentColor(config.bot.color)
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
                await channel.send({
                    components: [c],
                    flags: MessageFlags.IsComponentsV2,
                    allowedMentions: { users: winners },
                }).catch(() => undefined);
            }
            return { ok: true, record: endedRecord, winners };
        } finally {
            this.processing.delete(messageId);
        }
    }

    async reroll(messageId, count = null) {
        const g = stores.getGiveaway(messageId);
        if (!g) return { ok: false, reason: 'not_found' };
        if (!g.ended) return { ok: false, reason: 'not_ended' };
        const winners = pickWinners(g.participants || [], count || g.winnerCount || 1, g.hostId);
        if (!winners.length) return { ok: false, reason: 'no_participants' };

        const updated = { ...g, winners };
        await stores.setGiveaway(updated);

        const { channel, message } = await this.fetchMessage(updated);
        if (message) await message.edit(buildGiveawayPayload(updated)).catch(() => undefined);
        if (channel) {
            const c = new ContainerBuilder().setAccentColor(config.bot.color)
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(
                    withEmoji(emojis.gwy, `New winner${winners.length > 1 ? 's' : ''} for **${escapeMarkdown(updated.prize)}**: ${winners.map((w) => `<@${w}>`).join(', ')}!`),
                ));
            await channel.send({
                components: [c],
                flags: MessageFlags.IsComponentsV2,
                allowedMentions: { users: winners },
            }).catch(() => undefined);
        }
        return { ok: true, winners, record: updated };
    }

    async pause(messageId) {
        const g = stores.getGiveaway(messageId);
        if (!g) return { ok: false, reason: 'not_found' };
        if (g.ended) return { ok: false, reason: 'already_ended' };
        if (g.paused) return { ok: false, reason: 'already_paused' };

        const remainingMs = Math.max(5_000, Number(g.endTime) - Date.now());
        const updated = { ...g, paused: true, pausedAt: Date.now(), remainingMs };
        await stores.setGiveaway(updated);
        const { message } = await this.fetchMessage(updated);
        if (message) await message.edit(buildGiveawayPayload(updated)).catch(() => undefined);
        return { ok: true, record: updated };
    }

    async resume(messageId) {
        const g = stores.getGiveaway(messageId);
        if (!g) return { ok: false, reason: 'not_found' };
        if (g.ended) return { ok: false, reason: 'already_ended' };
        if (!g.paused) return { ok: false, reason: 'not_paused' };

        const remainingMs = Math.max(5_000, Number(g.remainingMs) || 60_000);
        const updated = { ...g, paused: false, pausedAt: null, remainingMs: null, endTime: Date.now() + remainingMs };
        await stores.setGiveaway(updated);
        const { message } = await this.fetchMessage(updated);
        if (message) await message.edit(buildGiveawayPayload(updated)).catch(() => undefined);
        return { ok: true, record: updated };
    }

    async remove(messageId) {
        const g = stores.getGiveaway(messageId);
        if (!g) return { ok: false, reason: 'not_found' };
        await stores.deleteGiveaway(messageId);
        const { message } = await this.fetchMessage(g);
        if (message) await message.delete().catch(() => undefined);
        return { ok: true, record: g };
    }

    async tick() {
        const now = Date.now();
        const all = stores.getAllGiveaways();
        for (const g of all) {
            if (!g.ended && !g.paused && Number(g.endTime) <= now) {
                await this.end(g.messageId);
            } else if (g.ended && Number(g.endedAt || g.endTime || 0) + 7 * 24 * 60 * 60 * 1000 < now) {
                await stores.deleteGiveaway(g.messageId);
            }
        }
    }
}

function canManageGiveaways(source) {
    const actor = actorOf(source);
    if (isOwner(actor?.id, source.client)) return true;
    return Boolean(source.member?.permissions?.has(PermissionFlagsBits.ManageChannels)
        || source.member?.permissions?.has(PermissionFlagsBits.ManageGuild));
}

async function resolveTargetGiveaway(source, messageIdArg, { filter, emptyMessage, placeholder, onResolved }) {
    const guildList = stores.getGuildGiveaways(source.guild.id).filter(filter);
    const id = messageIdArg ? String(messageIdArg).trim() : null;

    if (id) {
        const direct = stores.getGiveaway(id);
        if (!direct || direct.guildId !== source.guild.id || !filter(direct)) {
            return say(source, 'No matching giveaway found with that message ID in this server.', { emoji: emojis.cross });
        }
        return onResolved(direct, source);
    }

    const inChannel = guildList.filter((g) => g.channelId === source.channel.id);
    const list = inChannel.length ? inChannel : guildList;
    if (!list.length) return say(source, emptyMessage, { emoji: emojis.info });
    if (list.length === 1) return onResolved(list[0], source);

    const actor = actorOf(source);
    const selectId = `gpick_${actor.id}_${Date.now()}`;
    const menu = new StringSelectMenuBuilder()
        .setCustomId(selectId)
        .setPlaceholder(placeholder || 'Select a giveaway')
        .addOptions(list.slice(0, 25).map((g) => ({
            label: truncate(g.prize || 'Giveaway', 100),
            description: `ID: ${g.messageId} · Entries: ${(g.participants || []).length}`,
            value: g.messageId,
            ...(emojis.gwy ? { emoji: emojis.gwy } : {}),
        })));

    const c = new ContainerBuilder().setAccentColor(config.bot.color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(withEmoji(emojis.gwy, 'Multiple matching giveaways found. Select one below:')))
        .addActionRowComponents(new ActionRowBuilder().addComponents(menu));

    const msg = isInteraction(source)
        ? await source.reply({ components: [c], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral, withResponse: true }).then((r) => r.resource?.message || source.fetchReply())
        : await respond(source, { components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });

    if (!msg?.createMessageComponentCollector) return null;

    const collector = msg.createMessageComponentCollector({
        componentType: ComponentType.StringSelect,
        time: 45_000,
    });
    collector.on('collect', async (sel) => {
        if (sel.customId !== selectId) return null;
        if (sel.user.id !== actor.id) return say(sel, 'Only the command user can select a giveaway.', { emoji: emojis.warn });
        collector.stop('picked');
        const picked = stores.getGiveaway(sel.values[0]);
        if (!picked) return sel.update({ ...{ components: [new ContainerBuilder().setAccentColor(config.bot.color).addTextDisplayComponents(new TextDisplayBuilder().setContent(withEmoji(emojis.cross, 'Giveaway no longer exists.')))] }, flags: MessageFlags.IsComponentsV2 });
        return onResolved(picked, sel, true);
    });
    return null;
}

module.exports = {
    GiveawayManager,
    buildGiveawayPayload,
    pickWinners,
    canManageGiveaways,
    resolveTargetGiveaway,
};
