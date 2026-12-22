'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { command } = require('./_shared');
const { actorOf, respond, say } = require('../handlers/guards');
const views = require('../ui/views');

function showLiked(source, { t }, page) {
    const user = actorOf(source);
    const songs = stores.getLiked(user.id);
    if (!songs.length) return say(source, 'You have no liked songs yet.', { emoji: emojis.info });
    return respond(source, views.likedView(t, { songs, userId: user.id, page }));
}

module.exports = {
    category: 'favourites',
    aliases: ['liked', 'favs', 'favorites'],
    data: command('showliked', 'Show your liked songs')
        .addIntegerOption((option) => option.setName('page').setDescription('Page number').setMinValue(1)),

    execute(interaction, ctx) {
        const page = (interaction.options.getInteger('page') ?? 1) - 1;
        return showLiked(interaction, ctx, page);
    },

    executePrefix(message, args, ctx) {
        const raw = Number.parseInt(args[0], 10);
        const page = Number.isInteger(raw) && raw > 0 ? raw - 1 : 0;
        return showLiked(message, ctx, page);
    },
};
