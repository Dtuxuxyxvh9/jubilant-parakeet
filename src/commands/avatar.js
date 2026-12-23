'use strict';

const { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js');
const emojis = require('../emojis');
const { escapeMarkdown, safeUrl, truncate } = require('../core/format');
const { resolveUser } = require('../features/resolve');
const { respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runAvatar(source, args = []) {
    const user = await resolveUser(source, args, 'user', { allowSelf: true, allowReply: true });
    const member = await source.guild?.members?.fetch?.(user.id).catch(() => null);

    const globalUrl = user.displayAvatarURL({ size: 4096 });
    const serverUrl = member?.avatar ? member.displayAvatarURL({ size: 4096 }) : null;
    const primary = serverUrl || globalUrl;

    const c = views.container();
    c.addTextDisplayComponents(views.text(
        `### ${views.withEmoji(emojis.catImage, `${escapeMarkdown(truncate(user.tag || user.username, 60))} — Avatar`)}`
        + (serverUrl ? `\n-# Showing server avatar (global link included below)` : ''),
    ));
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(primary)));

    const buttons = [
        ['PNG', user.displayAvatarURL({ extension: 'png', size: 4096 })],
        ['JPG', user.displayAvatarURL({ extension: 'jpg', size: 4096 })],
        ['WEBP', user.displayAvatarURL({ extension: 'webp', size: 4096 })],
        serverUrl ? ['Global Avatar', globalUrl] : null,
    ].filter((item) => item && safeUrl(item[1]));

    if (buttons.length) {
        c.addActionRowComponents(views.row(...buttons.map(([label, url]) => {
            const btn = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);
            if (emojis.arrowright) btn.setEmoji(emojis.arrowright);
            return btn;
        })));
    }

    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'image',
    aliases: ['av', 'pfp'],
    data: command('avatar', 'View a user\'s avatar in high resolution')
        .addUserOption((opt) => opt.setName('user').setDescription('Target user').setRequired(false)),
    execute(interaction) {
        return runAvatar(interaction);
    },
    executePrefix(message, args) {
        return runAvatar(message, args);
    },
};
