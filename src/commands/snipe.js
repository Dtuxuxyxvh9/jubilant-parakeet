'use strict';

const { MediaGalleryBuilder, MediaGalleryItemBuilder, PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { formatTimestamp } = require('../core/duration');
const { isOwner } = require('../core/permissions');
const { escapeMarkdown, truncate, safeUrl } = require('../core/format');
const { isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runSnipe(source, args = []) {
    const client = source.client;
    const channel = source.channel;
    const user = isInteraction(source) ? source.user : source.author;

    if (!isInteraction(source) && args[0]?.toLowerCase() === 'clear') {
        const canManage = source.member?.permissions?.has(PermissionFlagsBits.ManageMessages) || isOwner(user.id, client);
        if (!canManage) return say(source, 'You need `Manage Messages` permission to clear channel snipes.', { emoji: emojis.warn });
        client.snipes?.clear(channel.id);
        return say(source, 'Cleared sniped messages for this channel.', { emoji: emojis.del || emojis.check });
    }

    const pos = isInteraction(source)
        ? (source.options.getInteger('position') || 1)
        : Math.max(1, Math.min(5, Number.parseInt(args[0], 10) || 1));

    const snipe = client.snipes?.get(channel.id, pos - 1);
    if (!snipe) {
        return say(source, pos > 1 ? `No deleted message found at position #${pos}.` : 'There are no recently deleted messages to snipe in this channel.', { emoji: emojis.info });
    }

    const historyCount = client.snipes.list(channel.id).length;
    const c = views.container();
    views.headline(
        c,
        `### ${views.withEmoji(emojis.unhide, `Sniped Message (${pos}/${historyCount})`)}\n`
        + `${views.withEmoji(emojis.statsMessages, `**Author:** <@${snipe.authorId}> (${escapeMarkdown(snipe.authorTag)})`)}\n`
        + `${views.withEmoji(emojis.timer, `**Deleted:** ${formatTimestamp(snipe.timestamp, 'R')}`)}`,
        safeUrl(snipe.authorAvatar),
    );
    c.addSeparatorComponents(views.separator());

    if (snipe.content) {
        c.addTextDisplayComponents(views.text(`**Content**\n> ${truncate(snipe.content, 1800)}`));
    }
    if (snipe.image && safeUrl(snipe.image)) {
        c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(snipe.image)));
    } else if (snipe.attachments?.length) {
        const links = snipe.attachments.map((a) => `- [${escapeMarkdown(truncate(a.name, 50))}](${a.url})`).join('\n');
        c.addTextDisplayComponents(views.text(`**Attachments**\n${links}`));
    }

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['sn', 'lastdeleted'],
    data: command('snipe', 'View recently deleted messages in this channel')
        .addIntegerOption((opt) => opt.setName('position').setDescription('Position from 1 (latest) to 5').setMinValue(1).setMaxValue(5).setRequired(false)),
    execute(interaction) {
        return runSnipe(interaction);
    },
    executePrefix(message, args) {
        return runSnipe(message, args);
    },
};
