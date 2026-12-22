'use strict';

const {
    LabelBuilder,
    MessageFlags,
    ModalBuilder,
    PermissionFlagsBits,
    TextInputBuilder,
    TextInputStyle,
} = require('discord.js');
const emojis = require('../emojis');
const i18n = require('../core/i18n');
const stores = require('../core/stores');
const { isOwner } = require('../core/permissions');
const actions = require('../music/actions');
const views = require('../ui/views');
const { handleAfkInteraction } = require('../features/afk');
const { handleRelationshipInteraction } = require('../features/relationships');
const { guardCommandAccess } = require('../features/commandRules');
const { checkVoice, say, IGNORED_CODES } = require('./guards');
const { playFromSource } = require('../commands/play');
const { searches } = require('../commands/search');
const { showLyrics, pages: lyricsPages } = require('../commands/lyrics');
const { handleHelpInteraction } = require('../commands/help');
const log = require('../core/logger').createLogger('interactions');

const { ID } = views;

const asUpdate = (payload) => ({ ...payload, flags: payload.flags & ~MessageFlags.Ephemeral });

function context(interaction) {
    return {
        client: interaction.client,
        manager: interaction.client.music,
        t: i18n.forInteraction(interaction),
        prefix: stores.guildPrefix(interaction.guildId),
        isPrefix: false,
    };
}

// ─── Panel controls ────────────────────────────────────────────────────

async function updatePanel(interaction, manager, player) {
    const payload = manager.panelPayload(player);
    if (!payload) return;
    await interaction.update(payload);
    manager.adoptPanel(player.guildId, interaction.message);
    manager.changed(player, { refresh: false });
}

function volumeModal(t, volume) {
    return new ModalBuilder()
        .setCustomId(ID.volumeModal)
        .setTitle(t('buttonhandler.set_volume_title').slice(0, 45))
        .addLabelComponents(new LabelBuilder()
            .setLabel(t('buttonhandler.volume_label').slice(0, 45))
            .setTextInputComponent(new TextInputBuilder()
                .setCustomId(ID.volumeInput)
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMinLength(1)
                .setMaxLength(3)
                .setValue(String(volume))));
}

async function handlePanel(interaction, ctx) {
    const { t, manager } = ctx;
    const guildId = interaction.guildId;
    const player = manager.getQueue(guildId);

    if (!player?.queue?.current || !manager.isCurrentPanel(guildId, interaction.message.id)) {
        return interaction.update(views.endedPanel(t, { title: t('musicmanager.playback_ended') }));
    }

    if (interaction.customId === ID.queue) {
        const snap = manager.snapshot(player);
        return interaction.reply(views.queueView(t, { current: snap.song, upcoming: snap.upcoming }));
    }
    if (interaction.customId === ID.lyrics) {
        const song = manager.snapshot(player).song;
        return showLyrics(interaction, ctx, song);
    }

    const check = checkVoice(interaction, manager, t);
    if (check.error) return say(interaction, check.error, { emoji: check.emoji });

    const run = (action) => actions.safely(action, t);
    switch (interaction.customId) {
        case ID.pause:
        case ID.loop:
        case ID.autoplay:
        case ID.shuffle:
        case ID.filter: {
            const outcome = await run(() => {
                if (interaction.customId === ID.pause) return actions.togglePause(player, t);
                if (interaction.customId === ID.loop) return actions.setLoop(player, t);
                if (interaction.customId === ID.autoplay) return actions.toggleAutoplay(player, t);
                if (interaction.customId === ID.shuffle) return actions.shuffle(player, t);
                return actions.setFilter(player, t, interaction.values[0]);
            });
            if (!outcome.ok) return say(interaction, outcome.message, { emoji: outcome.emoji });
            return updatePanel(interaction, manager, player);
        }
        case ID.volume:
            return interaction.showModal(volumeModal(t, player.volume));
        case ID.skip:
        case ID.previous: {
            await interaction.deferUpdate();
            const outcome = await run(() => (interaction.customId === ID.skip ? actions.skip(player, t) : actions.previous(player, t)));
            if (!outcome.ok) return interaction.followUp(views.notice(outcome.message, { emoji: outcome.emoji }));
            return null;
        }
        case ID.stop:
            await interaction.deferUpdate();
            return actions.stop(player, t, manager);
        default:
            return null;
    }
}

async function handleVolumeModal(interaction, { t, manager }) {
    const check = checkVoice(interaction, manager, t);
    if (check.error) return say(interaction, check.error, { emoji: check.emoji });
    const value = interaction.fields.getTextInputValue(ID.volumeInput).trim();
    const outcome = await actions.setVolume(check.queue, t, /^\d+$/.test(value) ? Number(value) : NaN);
    if (!outcome.ok) return say(interaction, outcome.message, { emoji: outcome.emoji });
    if (interaction.isFromMessage() && manager.isCurrentPanel(check.queue.guildId, interaction.message.id)) {
        return updatePanel(interaction, manager, check.queue);
    }
    manager.changed(check.queue);
    return say(interaction, outcome.message, { emoji: outcome.emoji });
}

// ─── Views with pages ──────────────────────────────────────────────────

async function handleQueuePage(interaction, { t, manager }) {
    const player = manager.getQueue(interaction.guildId);
    if (!player?.queue?.current) return interaction.update(asUpdate(views.notice(t('commands.nowplaying.no_track'), { emoji: emojis.info })));
    const page = Number(interaction.customId.slice(ID.queuePage.length)) || 0;
    const snap = manager.snapshot(player);
    return interaction.update(asUpdate(views.queueView(t, { current: snap.song, upcoming: snap.upcoming, page })));
}

async function handleLyricsPage(interaction, { t }) {
    const [token, page] = interaction.customId.slice(ID.lyricsPage.length).split(':');
    const found = lyricsPages.get(token);
    if (!found) return interaction.update(asUpdate(views.notice(t('buttonhandler.lyrics_unavailable'), { emoji: emojis.info })));
    return interaction.update(asUpdate(views.lyricsView(t, { ...found, token, page: Number(page) || 0 })));
}

async function handleLikedPage(interaction, { t }) {
    const [userId, pageStr] = interaction.customId.slice(ID.likedPage.length).split(':');
    if (userId !== interaction.user.id) {
        return say(interaction, 'Only the user who ran this command can change pages.', { emoji: emojis.warn });
    }
    const songs = stores.getLiked(userId);
    return interaction.update(asUpdate(views.likedView(t, { songs, userId, page: Number(pageStr) || 0 })));
}

async function handleSearchPick(interaction, ctx) {
    const { t } = ctx;
    const token = interaction.customId.slice(ID.search.length);
    const entry = searches.get(token);
    const song = entry?.results[Number(interaction.values[0])];
    if (!entry || entry.userId !== interaction.user.id || !song) {
        return interaction.update(asUpdate(views.notice(t('buttonhandler.search_expired'), { emoji: emojis.warn })));
    }
    await interaction.deferUpdate();
    return playFromSource(interaction, ctx, song.url);
}

async function handleLanguage(interaction, { t, manager }) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return say(interaction, t('commands.language.permission_required_button'), { emoji: emojis.warn });
    }
    const code = interaction.values[0];
    await i18n.setGuildLanguage(interaction.guildId, code);
    const name = i18n.list().find((lang) => lang.code === code)?.name || code;
    manager.refreshPanel(interaction.guildId);
    return interaction.update(asUpdate(views.notice(t('commands.language.changed_desc', { language: name }), { emoji: emojis.check })));
}

// ─── Router ────────────────────────────────────────────────────────────

async function route(interaction) {
    if (!interaction.inCachedGuild()) return null;

    if (!isOwner(interaction.user.id, interaction.client) && stores.isBlacklisted(interaction.user.id)) {
        if (interaction.isAutocomplete()) return interaction.respond([]);
        const block = stores.getBlacklist(interaction.user.id);
        return say(
            interaction,
            `You are blacklisted from using this bot.${block?.reason ? ` Reason: **${block.reason}**` : ''}`,
            { emoji: emojis.cross },
        );
    }

    const ctx = context(interaction);

    if (interaction.isChatInputCommand()) {
        const command = interaction.client.commands.get(interaction.commandName);
        if (!command) return null;
        if (!(await guardCommandAccess(interaction, command.data.name))) return null;
        return command.execute(interaction, ctx);
    }
    if (interaction.isAutocomplete()) {
        const command = interaction.client.commands.get(interaction.commandName);
        return command?.autocomplete?.(interaction, ctx);
    }
    if (interaction.isModalSubmit()) {
        if (interaction.customId === ID.volumeModal) return handleVolumeModal(interaction, ctx);
        return null;
    }
    if (interaction.isButton() || interaction.isStringSelectMenu()) {
        const id = interaction.customId;
        if (id.startsWith('m:')) return handlePanel(interaction, ctx);
        if (id.startsWith(ID.queuePage)) return handleQueuePage(interaction, ctx);
        if (id.startsWith(ID.lyricsPage)) return handleLyricsPage(interaction, ctx);
        if (id.startsWith(ID.likedPage)) return handleLikedPage(interaction, ctx);
        if (id.startsWith(ID.search)) return handleSearchPick(interaction, ctx);
        if (id === ID.language) return handleLanguage(interaction, ctx);
        if (id === ID.helpCategory || id.startsWith(ID.helpPage)) return handleHelpInteraction(interaction, ctx);
        if (id.startsWith('afk:')) return handleAfkInteraction(interaction);
        if (id.startsWith('gwy:')) return interaction.client.giveaways?.handleJoinButton(interaction);
        if (id.startsWith('rel:')) return handleRelationshipInteraction(interaction);
    }
    return null;
}

async function onInteraction(interaction) {
    try {
        await route(interaction);
    } catch (error) {
        if (IGNORED_CODES.has(error?.code)) return;
        log.error(`Interaction ${interaction.commandName || interaction.customId || interaction.type} failed:`, error);
        if (interaction.isAutocomplete()) {
            await interaction.respond([]).catch(() => undefined);
            return;
        }
        const t = i18n.forInteraction(interaction);
        await say(interaction, t('buttonhandler.processing_error'), { emoji: emojis.cross }).catch(() => undefined);
    }
}

module.exports = { onInteraction, route, asUpdate, volumeModal };
