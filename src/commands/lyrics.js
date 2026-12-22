'use strict';

const { randomBytes } = require('node:crypto');
const emojis = require('../emojis');
const { command } = require('./_shared');
const { isInteraction, say, respond } = require('../handlers/guards');
const { TTLCache } = require('../core/cache');
const { findLyrics } = require('../music/lyrics');
const views = require('../ui/views');

const pages = new TTLCache({ ttlMs: 30 * 60_000, maxSize: 500 });

async function showLyrics(source, { t }, target) {
    if (isInteraction(source) && !source.deferred && !source.replied) {
        await source.deferReply({ flags: 'Ephemeral' });
    }
    const lookup = typeof target === 'string' ? { name: target } : target;
    let found = null;
    try {
        found = await findLyrics(lookup);
    } catch {
        return say(source, t('buttonhandler.lyrics_error'), { emoji: emojis.cross });
    }
    if (!found) return say(source, `${t('buttonhandler.no_lyrics_found')}\n-# ${emojis.dot} ${lookup.name}`, { emoji: emojis.info });
    const token = randomBytes(6).toString('hex');
    pages.set(token, found);
    return respond(source, views.lyricsView(t, { ...found, token, page: 0 }));
}

module.exports = {
    category: 'playback',
    aliases: ['ly'],
    pages,
    showLyrics,
    data: command('lyrics', 'Show the lyrics of the current song or any song')
        .addStringOption((option) => option.setName('song').setDescription('Song to look up (defaults to the current song)').setMaxLength(200)),

    async execute(interaction, ctx) {
        const query = interaction.options.getString('song')?.trim();
        if (query) return showLyrics(interaction, ctx, query);
        const player = ctx.manager.getQueue(interaction.guildId);
        if (!player?.queue?.current) return say(interaction, ctx.t('commands.nowplaying.no_track'), { emoji: emojis.info });
        return showLyrics(interaction, ctx, ctx.manager.snapshot(player).song);
    },

    async executePrefix(message, args, ctx) {
        const query = args.join(' ').trim();
        if (query) return showLyrics(message, ctx, query);
        const player = ctx.manager.getQueue(message.guildId);
        if (!player?.queue?.current) return say(message, ctx.t('commands.nowplaying.no_track'), { emoji: emojis.info });
        return showLyrics(message, ctx, ctx.manager.snapshot(player).song);
    },
};
