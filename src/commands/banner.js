'use strict';

const { ButtonBuilder, ButtonStyle, MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js');
const emojis = require('../emojis');
const { escapeMarkdown, safeUrl, truncate } = require('../core/format');
const { resolveUser } = require('../features/resolve');
const { isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function linkRow(url) {
    const clean = safeUrl(url);
    if (!clean) return null;
    const btn = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Open Full Banner').setURL(clean);
    if (emojis.arrowright) btn.setEmoji(emojis.arrowright);
    return views.row(btn);
}

async function runBanner(source, ctx, args = []) {
    if (isInteraction(source) && !source.deferred && !source.replied) await source.deferReply();

    const wantServer = isInteraction(source)
        ? source.options.getString('target') === 'server'
        : (ctx?.invoked === 'serverbanner' || ['server', 'guild', 's'].includes(args[0]?.toLowerCase()));

    if (wantServer) {
        const bannerUrl = source.guild.bannerURL?.({ size: 4096, extension: 'png' });
        if (!bannerUrl) return say(source, 'This server does not have a banner set.', { emoji: emojis.info });
        const c = views.container();
        c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.catImage, `${escapeMarkdown(truncate(source.guild.name, 70))} — Server Banner`)}`));
        c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(bannerUrl)));
        const row = linkRow(bannerUrl);
        if (row) c.addActionRowComponents(row);
        return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
    }

    const user = await resolveUser(source, args, 'user', { allowSelf: true, allowReply: true });
    const full = await source.client.users.fetch(user.id, { force: true }).catch(() => user);
    const bannerUrl = full.bannerURL?.({ size: 4096 });
    if (!bannerUrl) {
        return say(source, `<@${full.id}> does not have a profile banner.`, { emoji: emojis.info });
    }

    const c = views.container();
    c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.catImage, `${escapeMarkdown(truncate(full.tag || full.username, 70))} — Banner`)}`));
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(bannerUrl)));
    const row = linkRow(bannerUrl);
    if (row) c.addActionRowComponents(row);
    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'utility',
    aliases: ['userbanner', 'serverbanner'],
    data: command('banner', 'View a user banner or this server banner')
        .addUserOption((opt) => opt.setName('user').setDescription('User whose banner to view').setRequired(false))
        .addStringOption((opt) => opt
            .setName('target')
            .setDescription('View user or server banner')
            .addChoices({ name: 'User Banner', value: 'user' }, { name: 'Server Banner', value: 'server' })
            .setRequired(false)),
    execute(interaction, ctx) {
        return runBanner(interaction, ctx);
    },
    executePrefix(message, args, ctx) {
        return runBanner(message, ctx, args);
    },
};
