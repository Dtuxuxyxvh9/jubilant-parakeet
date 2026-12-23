'use strict';

const { AttachmentBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js');
const emojis = require('../emojis');
const { escapeMarkdown, truncate } = require('../core/format');
const { generateEffect, EFFECTS } = require('../features/image');
const { resolveUser, resolveImageInput } = require('../features/resolve');
const { actorOf, isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

const FILTER_CHOICES = [
    { name: 'Wasted', value: 'wasted' },
    { name: 'Blur', value: 'blur' },
    { name: 'Pixelate', value: 'pixelate' },
    { name: 'Invert', value: 'invert' },
    { name: 'Greyscale', value: 'greyscale' },
    { name: 'Sepia', value: 'sepia' },
    { name: 'Jail', value: 'jail' },
    { name: 'Wanted', value: 'wanted' },
];

async function renderImageCommand(source, ctx, args = [], forcedEffect = null, headerTitle = null) {
    if (isInteraction(source) && !source.deferred && !source.replied) await source.deferReply();

    let effect = forcedEffect;
    let userArgs = [...args];

    if (!effect) {
        if (isInteraction(source)) {
            effect = source.options.getString('filter') || 'wasted';
        } else if (EFFECTS[ctx?.invoked]) {
            effect = ctx.invoked;
        } else if (userArgs[0] && EFFECTS[userArgs[0].toLowerCase()]) {
            effect = userArgs.shift().toLowerCase();
        } else {
            return say(
                source,
                `Specify an effect: \`${FILTER_CHOICES.map((c) => c.value).join('`, `')}\`.`,
                { emoji: emojis.info },
            );
        }
    }

    const user = await resolveUser(source, userArgs, 'user', { allowSelf: true, allowReply: true });
    const imgUrl = resolveImageInput(source, userArgs, user);
    if (!imgUrl) return say(source, 'Could not resolve a target user or image URL.', { emoji: emojis.warn });

    let buffer;
    try {
        buffer = await generateEffect(imgUrl, effect);
    } catch (error) {
        return say(source, `Could not generate image: ${error.message}`, { emoji: emojis.cross });
    }

    const filename = `${effect}.png`;
    const attachment = new AttachmentBuilder(buffer, { name: filename });
    const title = headerTitle || `${effect.charAt(0).toUpperCase() + effect.slice(1)} — ${escapeMarkdown(truncate(user?.displayName || user?.username || 'Image', 50))}`;
    const actor = actorOf(source);

    const titleEmoji = effect === 'jail' ? emojis.lock : (effect === 'wanted' ? emojis.catMod : emojis.catImage);
    const c = views.container();
    c.addTextDisplayComponents(views.text(`### ${views.withEmoji(titleEmoji, title)}`));
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${filename}`)));
    c.addTextDisplayComponents(views.text(`-# Requested by ${escapeMarkdown(actor.displayName || actor.username)}`));

    return respond(source, { files: [attachment], components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

module.exports = {
    category: 'image',
    aliases: ['img', 'blur', 'pixelate', 'invert', 'greyscale', 'sepia', 'wasted'],
    data: command('image', 'Apply image filters and overlays to an avatar or image')
        .addStringOption((opt) => opt
            .setName('filter')
            .setDescription('Image filter to apply')
            .addChoices(...FILTER_CHOICES)
            .setRequired(true))
        .addUserOption((opt) => opt.setName('user').setDescription('Target user avatar').setRequired(false))
        .addAttachmentOption((opt) => opt.setName('image').setDescription('Optional image attachment').setRequired(false)),
    renderImageCommand,
    execute(interaction, ctx) {
        return renderImageCommand(interaction, ctx);
    },
    executePrefix(message, args, ctx) {
        return renderImageCommand(message, ctx, args);
    },
};
