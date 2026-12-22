'use strict';

const {
    ActionRowBuilder,
    ChannelType,
    ComponentType,
    ModalBuilder,
    PermissionFlagsBits,
    TextInputBuilder,
    TextInputStyle,
    ButtonStyle,
} = require('discord.js');
const emojis = require('../emojis');
const { parseDuration, formatTimestamp } = require('../core/duration');
const { canManageGiveaways } = require('../features/giveaways');
const { actorOf, isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function launchGiveaway(source, { channel, hostId, prize, winnerCount, durationMs, requiredRoleId }) {
    const botPerms = channel.permissionsFor(channel.guild.members.me);
    if (!botPerms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
        return say(source, `I need **View Channel** and **Send Messages** permissions in <#${channel.id}>.`, { emoji: emojis.warn });
    }
    const { record } = await source.client.giveaways.create({
        channel,
        hostId,
        prize,
        winnerCount,
        durationMs,
        requiredRoleId,
    });
    return say(
        source,
        `Giveaway for **${record.prize}** started in <#${channel.id}>! Ends ${formatTimestamp(record.endTime, 'R')}.`,
        { emoji: emojis.check },
    );
}

async function runGStart(source, args = []) {
    if (!canManageGiveaways(source)) {
        return say(source, 'You need **Manage Channels** or **Manage Server** permission to start giveaways.', { emoji: emojis.warn });
    }

    const actor = actorOf(source);
    if (isInteraction(source)) {
        const prize = source.options.getString('prize', true).trim();
        const durStr = source.options.getString('duration', true);
        const winners = source.options.getInteger('winners', true);
        const channel = source.options.getChannel('channel') || source.channel;
        const requiredRole = source.options.getRole('required_role');

        const parsed = parseDuration(durStr, { allowPermanent: false, defaultUnitMonths: false });
        if (!parsed.ok) {
            return say(source, 'Invalid duration. Examples: `30s`, `10m`, `2h`, `3d`, `1w`.', { emoji: emojis.warn });
        }
        return launchGiveaway(source, {
            channel,
            hostId: actor.id,
            prize,
            winnerCount: winners,
            durationMs: parsed.ms,
            requiredRoleId: requiredRole?.id || null,
        });
    }

    if (args.length >= 3) {
        const parsed = parseDuration(args[0], { allowPermanent: false, defaultUnitMonths: false });
        const winners = Number.parseInt(args[1], 10);
        const prize = args.slice(2).join(' ').trim();
        if (!parsed.ok || !Number.isInteger(winners) || winners < 1 || !prize) {
            return say(source, 'Usage: `gstart <duration> <winners> <prize>` (example: `gstart 10m 2 Nitro`).', { emoji: emojis.warn });
        }
        return launchGiveaway(source, {
            channel: source.channel,
            hostId: actor.id,
            prize,
            winnerCount: winners,
            durationMs: parsed.ms,
            requiredRoleId: null,
        });
    }

    // Interactive setup button + modal when run with no args
    const btnId = `gstart_open_${actor.id}_${Date.now()}`;
    const c = views.container()
        .addTextDisplayComponents(views.text(
            `### ${views.withEmoji(emojis.gwy, 'Giveaway Setup')}\n`
            + 'Click below to create a giveaway in this channel, or pass `duration`, `winners`, and `prize` directly.',
        ))
        .addActionRowComponents(views.row(views.button(btnId, 'Create Giveaway', ButtonStyle.Primary, emojis.gwy)));

    const msg = await respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
    if (!msg?.createMessageComponentCollector) return null;

    const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60_000 });
    collector.on('collect', async (btn) => {
        if (btn.customId !== btnId) return null;
        if (btn.user.id !== actor.id) return say(btn, 'Only the command user can open this setup.', { emoji: emojis.warn });

        const modalId = `gstart_modal_${actor.id}_${Date.now()}`;
        const modal = new ModalBuilder().setCustomId(modalId).setTitle('Create Giveaway');
        modal.addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('g_prize').setLabel('Prize').setStyle(TextInputStyle.Short).setPlaceholder('Discord Nitro').setRequired(true).setMaxLength(150),
            ),
            new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('g_dur').setLabel('Duration (e.g. 10m, 2h, 3d)').setStyle(TextInputStyle.Short).setPlaceholder('10m').setRequired(true),
            ),
            new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('g_win').setLabel('Number of Winners').setStyle(TextInputStyle.Short).setValue('1').setRequired(true),
            ),
        );

        await btn.showModal(modal);
        try {
            const sub = await btn.awaitModalSubmit({ time: 60_000, filter: (i) => i.customId === modalId && i.user.id === actor.id });
            const prize = sub.fields.getTextInputValue('g_prize').trim();
            const parsed = parseDuration(sub.fields.getTextInputValue('g_dur'), { allowPermanent: false, defaultUnitMonths: false });
            const winners = Number.parseInt(sub.fields.getTextInputValue('g_win'), 10);
            if (!parsed.ok || !Number.isInteger(winners) || winners < 1 || !prize) {
                return say(sub, 'Invalid prize, duration, or winner count.', { emoji: emojis.cross });
            }
            collector.stop('created');
            await sub.deferUpdate();
            await msg.delete().catch(() => undefined);
            await source.client.giveaways.create({
                channel: source.channel,
                hostId: actor.id,
                prize,
                winnerCount: winners,
                durationMs: parsed.ms,
            });
            return null;
        } catch {
            // Cancelled or timed out
        }
        return null;
    });
    return null;
}

module.exports = {
    category: 'giveaway',
    aliases: ['giveawaystart', 'gcreate'],
    data: command('gstart', 'Start a new giveaway')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addStringOption((opt) => opt.setName('prize').setDescription('Prize to give away').setMaxLength(150).setRequired(true))
        .addStringOption((opt) => opt.setName('duration').setDescription('Duration (e.g. 10m, 2h, 3d)').setRequired(true))
        .addIntegerOption((opt) => opt.setName('winners').setDescription('Number of winners').setMinValue(1).setMaxValue(50).setRequired(true))
        .addChannelOption((opt) => opt
            .setName('channel')
            .setDescription('Target channel (defaults to current)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false))
        .addRoleOption((opt) => opt.setName('required_role').setDescription('Optional required role to join').setRequired(false)),
    execute(interaction) {
        return runGStart(interaction);
    },
    executePrefix(message, args) {
        return runGStart(message, args);
    },
};
