'use strict';

const config = require('../config');
const emojis = require('../emojis');
const stores = require('../core/stores');
const { command } = require('./_shared');
const { isInteraction, actorOf, checkVoice, panelChannel, say } = require('../handlers/guards');
const { hasAvailableNodes, waitForNodeConnection } = require('../music/resilient');

async function playLikedSongs(source, ctx) {
    const { t, manager } = ctx;
    const check = checkVoice(source, manager, t, { requireQueue: false, join: true });
    if (check.error) return say(source, check.error, { emoji: check.emoji });

    const user = actorOf(source);
    const liked = stores.getLiked(user.id);
    if (!liked.length) return say(source, 'You have no liked songs yet.', { emoji: emojis.info });

    if (isInteraction(source) && !source.deferred && !source.replied) {
        await source.deferReply({ flags: 'Ephemeral' });
    }

    if (!hasAvailableNodes(manager.kazagumo) && !(await waitForNodeConnection(manager.kazagumo, 5000))) {
        return say(source, t('errors.network_error'), { emoji: emojis.cross });
    }

    const player = await manager.ensurePlayer(check.channel, panelChannel(source));
    const currentTotal = player.queue.length + (player.queue.current ? 1 : 0);
    const capacity = config.bot.maxQueueSize - currentTotal;
    if (capacity <= 0) return say(source, t('ui.queue_full', { max: config.bot.maxQueueSize }), { emoji: emojis.warn });

    const toLoad = liked.slice(0, capacity);
    let added = 0;

    for (const item of toLoad) {
        const query = item.url || item.title;
        if (!query) continue;
        const res = await manager.search(query, { requester: user, nodeName: player.shoukaku?.node?.name }).catch(() => null);
        if (res?.tracks?.[0]) {
            player.queue.add(res.tracks[0]);
            added++;
            if (!player.playing && !player.paused) {
                await player.play().catch(() => undefined);
            }
        }
    }

    if (!added) return say(source, t('musicplayer.no_results_found'), { emoji: emojis.cross });
    manager.changed(player);
    return say(source, `Queued **${added}** liked song(s).`, { emoji: emojis.play });
}

module.exports = {
    category: 'favourites',
    aliases: ['pfav', 'playfav', 'playfavorites'],
    data: command('playliked', 'Play all your liked songs'),

    execute(interaction, ctx) {
        return playLikedSongs(interaction, ctx);
    },

    executePrefix(message, _args, ctx) {
        return playLikedSongs(message, ctx);
    },
};
