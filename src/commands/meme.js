'use strict';

const { ButtonStyle, ComponentType, MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js');
const emojis = require('../emojis');
const { escapeMarkdown, safeUrl, truncate } = require('../core/format');
const { fetchMeme } = require('../features/fun');
const { actorOf, isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function buildMemePayload(meme, btnId, disabled = false) {
    const c = views.container();
    c.addTextDisplayComponents(views.text(
        `### ${views.withEmoji(emojis.dance, escapeMarkdown(truncate(meme.title || 'Random Meme', 180)))}\n`
        + `-# ${views.withEmoji(emojis.dot, `r/${escapeMarkdown(meme.subreddit || 'memes')}`)} · ${views.withEmoji(emojis.like, `${meme.ups ?? 0} upvotes`)}`,
    ));
    if (safeUrl(meme.url)) {
        c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(meme.url)));
    }
    const nextBtn = views.button(btnId, 'Next Meme', ButtonStyle.Primary, emojis.shuffle).setDisabled(disabled);
    c.addActionRowComponents(views.row(nextBtn));
    return { components: [c], flags: views.V2, allowedMentions: { parse: [] } };
}

async function runMeme(source) {
    if (isInteraction(source) && !source.deferred && !source.replied) await source.deferReply();
    const meme = await fetchMeme().catch(() => null);
    if (!meme) return say(source, 'Could not load a meme right now. Please try again in a moment.', { emoji: emojis.warn });

    const actor = actorOf(source);
    const btnId = `meme_next_${actor.id}_${Date.now()}`;
    let current = meme;

    const msg = isInteraction(source)
        ? await source.editReply(buildMemePayload(current, btnId))
        : await respond(source, buildMemePayload(current, btnId));

    if (!msg?.createMessageComponentCollector) return null;

    const collector = msg.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: 90_000,
    });
    collector.on('collect', async (btn) => {
        if (btn.customId !== btnId) return null;
        if (btn.user.id !== actor.id) return say(btn, 'Run `/meme` to roll your own memes!', { emoji: emojis.warn });
        await btn.deferUpdate();
        const next = await fetchMeme().catch(() => null);
        if (!next) return null;
        current = next;
        return btn.editReply(buildMemePayload(current, btnId)).catch(() => undefined);
    });
    collector.on('end', () => {
        msg.edit(buildMemePayload(current, btnId, true)).catch(() => undefined);
    });
    return null;
}

module.exports = {
    category: 'image',
    aliases: ['memes'],
    data: command('meme', 'Fetch a fresh random SFW meme'),
    execute(interaction) {
        return runMeme(interaction);
    },
    executePrefix(message) {
        return runMeme(message);
    },
};
