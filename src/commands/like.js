'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { command } = require('./_shared');
const { actorOf, checkVoice, say } = require('../handlers/guards');
const { link } = require('../core/format');

async function likeCurrent(source, { t, manager }) {
    const check = checkVoice(source, manager, t);
    if (check.error) return say(source, check.error, { emoji: check.emoji });

    const track = check.queue.queue.current;
    const user = actorOf(source);
    const songs = [...stores.getLiked(user.id)];

    if (songs.some((item) => item.url === track.uri)) {
        return say(source, `${link(track.title, track.uri, 70)} is already in your liked songs.`, { emoji: emojis.info });
    }

    songs.push({
        title: track.title,
        url: track.uri,
        duration: track.length || 0,
        thumbnail: track.thumbnail || null,
        author: track.author || '',
        source: track.sourceName || 'youtube',
        addedAt: new Date().toISOString(),
    });
    await stores.setLiked(user.id, songs);

    return say(source, `Added ${link(track.title, track.uri, 70)} to your liked songs.`, { emoji: emojis.like });
}

module.exports = {
    category: 'favourites',
    aliases: ['fav', 'favourite', 'favorite'],
    data: command('like', 'Save the current song to your liked songs'),

    execute(interaction, ctx) {
        return likeCurrent(interaction, ctx);
    },

    executePrefix(message, _args, ctx) {
        return likeCurrent(message, ctx);
    },
};
