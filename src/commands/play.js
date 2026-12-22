'use strict';

const config = require('../config');
const emojis = require('../emojis');
const i18n = require('../core/i18n');
const { command } = require('./_shared');
const { isInteraction, checkVoice, panelChannel, say } = require('../handlers/guards');
const { choices } = require('../music/suggest');
const views = require('../ui/views');
const log = require('../core/logger').createLogger('play');

async function playFromSource(source, ctx, query, { next = false } = {}) {
    const { t, manager } = ctx;
    const check = checkVoice(source, manager, t, { requireQueue: false, join: true });
    if (check.error) return say(source, check.error, { emoji: check.emoji });

    let answered = false;
    const answer = async (outcome) => {
        answered = true;
        let message;
        let emoji = emojis.check;
        if (outcome.isPlaylist) {
            message = `${t('commands.play.playlist_success', { count: outcome.tracksCount })}\n-# ${emojis.dot} ${outcome.playlistName}`;
            if (outcome.truncated) message += `\n-# ${emojis.warn} ${t('ui.playlist_truncated', { max: config.bot.maxQueueSize })}`;
        } else if (outcome.started) {
            emoji = views.sourceEmoji(outcome.resolved);
            message = t('commands.play.track_started', { title: outcome.resolved.name });
        } else {
            emoji = emojis.add;
            message = t('commands.play.track_queued', { title: outcome.resolved.name, position: outcome.position });
        }
        if (!outcome.isPlaylist && outcome.resolved.fallbackFrom) {
            message += `\n-# ${emojis.info} ${t('ui.fallback_soundcloud')}`;
        }
        await say(source, message, { emoji });
    };

    try {
        const outcome = await manager.play({
            voiceChannel: check.channel,
            textChannel: panelChannel(source),
            member: source.member,
            query,
            position: next ? 1 : 0,
            onQueued: answer,
        });
        if (!answered) await answer(outcome);
        return null;
    } catch (error) {
        if (error?.errorCode === 'QUEUE_FULL') {
            return say(source, t('ui.queue_full', { max: config.bot.maxQueueSize }), { emoji: emojis.warn });
        }
        const key = manager.explainError(error);
        if (key === 'errors.unknown') log.error(`Failed to play "${query}":`, error);
        else log.warn(`Failed to play "${query}": ${error.message}`);
        return say(source, t(key), { emoji: emojis.cross });
    }
}

module.exports = {
    category: 'playback',
    aliases: ['p'],
    data: command('play', 'Play a song or playlist from YouTube, Spotify, SoundCloud or a link')
        .addStringOption((option) => option
            .setName('query')
            .setDescription('Song name or link')
            .setDescriptionLocalizations(i18n.localizations('commands.play.query_description'))
            .setRequired(true)
            .setMaxLength(1000)
            .setAutocomplete(true))
        .addBooleanOption((option) => option
            .setName('next')
            .setDescription('Play it right after the current song')),

    async execute(interaction, ctx) {
        await interaction.deferReply({ flags: 'Ephemeral' });
        return playFromSource(interaction, ctx, interaction.options.getString('query', true).trim(), {
            next: interaction.options.getBoolean('next') ?? false,
        });
    },

    async executePrefix(message, args, ctx) {
        const query = args.join(' ').trim();
        if (!query) {
            return say(message, `Usage: \`${ctx.prefix}play <song name or URL>\``, { emoji: emojis.info });
        }
        return playFromSource(message, ctx, query);
    },

    async autocomplete(interaction) {
        if (!isInteraction(interaction)) return;
        await interaction.respond(await choices(interaction.options.getFocused()));
    },

    playFromSource,
    playFromInteraction: playFromSource,
};
