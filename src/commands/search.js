'use strict';

const { randomBytes } = require('node:crypto');
const emojis = require('../emojis');
const { command } = require('./_shared');
const { isInteraction, actorOf, checkVoice, say, respond } = require('../handlers/guards');
const { TTLCache } = require('../core/cache');
const { toViewSong } = require('../music/manager');
const views = require('../ui/views');

const RESULTS = 10;
const searches = new TTLCache({ ttlMs: 10 * 60_000, maxSize: 500 });

async function runSearch(source, ctx, query) {
    const { t, manager } = ctx;
    const check = checkVoice(source, manager, t, { requireQueue: false, join: true });
    if (check.error) return say(source, check.error, { emoji: check.emoji });

    if (isInteraction(source) && !source.deferred && !source.replied) {
        await source.deferReply({ flags: 'Ephemeral' });
    }

    const user = actorOf(source);
    let results = [];
    try {
        const searchQuery = /^https?:\/\//i.test(query) ? query : `ytsearch:${query}`;
        const res = await manager.search(searchQuery, { requester: user });
        results = (res?.tracks || []).slice(0, RESULTS).map(toViewSong).filter(Boolean);
    } catch (error) {
        return say(source, t(manager.explainError(error)), { emoji: emojis.cross });
    }

    if (!results.length) return say(source, t('commands.search.no_results'), { emoji: emojis.info });

    const token = randomBytes(6).toString('hex');
    searches.set(token, { userId: user.id, results });
    return respond(source, views.searchView(t, { query, results, token }));
}

module.exports = {
    category: 'playback',
    aliases: ['find', 'se'],
    searches,
    data: command('search', 'Search YouTube and pick a song from the results')
        .addStringOption((option) => option.setName('query').setDescription('What to search for').setRequired(true).setMaxLength(200)),

    async execute(interaction, ctx) {
        return runSearch(interaction, ctx, interaction.options.getString('query', true).trim());
    },

    async executePrefix(message, args, ctx) {
        const query = args.join(' ').trim();
        if (!query) return say(message, `Usage: \`${ctx.prefix}search <query>\``, { emoji: emojis.info });
        return runSearch(message, ctx, query);
    },
};
