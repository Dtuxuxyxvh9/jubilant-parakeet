'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { command } = require('./_shared');
const { actorOf, say } = require('../handlers/guards');
const { link } = require('../core/format');

async function removeLiked(source, { t, manager }, position) {
    const user = actorOf(source);
    const songs = [...stores.getLiked(user.id)];
    if (!songs.length) return say(source, 'You have no liked songs.', { emoji: emojis.info });

    let index = -1;
    if (Number.isInteger(position)) {
        if (position < 1 || position > songs.length) {
            return say(source, t('ui.invalid_position', { position }), { emoji: emojis.warn });
        }
        index = position - 1;
    } else {
        const current = manager.getQueue(source.guildId)?.queue?.current;
        if (!current) {
            return say(source, 'Provide a song position from `/showliked` or play a liked song to remove it.', { emoji: emojis.info });
        }
        index = songs.findIndex((item) => item.url === current.uri);
        if (index === -1) {
            return say(source, 'The current song is not in your liked songs.', { emoji: emojis.info });
        }
    }

    const [removed] = songs.splice(index, 1);
    await stores.setLiked(user.id, songs);
    return say(source, `Removed ${link(removed.title, removed.url, 70)} from your liked songs.`, { emoji: emojis.remove });
}

module.exports = {
    category: 'favourites',
    aliases: ['unfav', 'removefav'],
    data: command('unlike', 'Remove a song from your liked songs')
        .addIntegerOption((option) => option.setName('position').setDescription('Position from /showliked (defaults to current song)').setMinValue(1)),

    execute(interaction, ctx) {
        return removeLiked(interaction, ctx, interaction.options.getInteger('position') ?? undefined);
    },

    executePrefix(message, args, ctx) {
        const pos = args[0] ? Number.parseInt(args[0], 10) : undefined;
        if (args[0] && !Number.isInteger(pos)) {
            return say(message, `Usage: \`${ctx.prefix}unlike [position]\``, { emoji: emojis.info });
        }
        return removeLiked(message, ctx, pos);
    },
};
