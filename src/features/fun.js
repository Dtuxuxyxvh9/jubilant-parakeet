'use strict';

const {
    ContainerBuilder,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    MessageFlags,
    SeparatorBuilder,
    TextDisplayBuilder,
} = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const { isInteraction, respond } = require('../handlers/guards');
const { command } = require('../commands/_shared');
const { resolveUser } = require('./resolve');

const API_BUILDERS = {
    'nekos.best': {
        url: (ep) => `https://nekos.best/api/v2/${ep}`,
        extract: (data) => data?.results?.[0]?.url || null,
    },
    otakugifs: {
        url: (ep) => `https://api.otakugifs.xyz/gif?reaction=${ep}`,
        extract: (data) => data?.url || null,
    },
};

function pickRandom(item) {
    if (Array.isArray(item)) return item[Math.floor(Math.random() * item.length)];
    return item;
}

async function fetchReactionGif(sources = [], fetchImpl = fetch) {
    for (const source of sources) {
        const builder = API_BUILDERS[source.api];
        if (!builder) continue;
        try {
            const res = await fetchImpl(builder.url(source.endpoint), { signal: AbortSignal.timeout(5000) });
            if (!res.ok) continue;
            const data = await res.json();
            const url = builder.extract(data);
            if (typeof url === 'string' && /^https?:\/\//i.test(url)) return url;
        } catch {
            // Try next fallback source
        }
    }
    return null;
}

function buildFunCard({ header, body, imageUrl, footer, allowedUsers = [] }) {
    const c = new ContainerBuilder().setAccentColor(config.bot.color);
    if (header) {
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(header));
        c.addSeparatorComponents(new SeparatorBuilder());
    }
    if (body) c.addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
    if (imageUrl) {
        c.addSeparatorComponents(new SeparatorBuilder());
        c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(imageUrl)));
    }
    if (footer) c.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footer}`));

    return {
        components: [c],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { users: [...new Set(allowedUsers.filter(Boolean))], repliedUser: false },
    };
}

function createReactionCommand(spec) {
    const builder = command(spec.name, spec.description)
        .addUserOption((opt) => opt.setName('user').setDescription('Target user').setRequired(false));

    async function run(source, ctx, args = []) {
        if (isInteraction(source) && !source.deferred && !source.replied) await source.deferReply();
        const author = isInteraction(source) ? source.user : source.author;
        const target = await resolveUser(source, args, 'user', { allowSelf: false, allowReply: true });

        let line;
        if (!target) {
            line = pickRandom(spec.messages.solo)(author);
        } else if (target.id === author.id) {
            line = pickRandom(spec.messages.self || spec.messages.solo)(author, target);
        } else if (target.id === ctx.client.user?.id && spec.messages.bot) {
            line = pickRandom(spec.messages.bot)(author, target);
        } else {
            line = pickRandom(spec.messages.target)(author, target);
        }

        const imageUrl = await fetchReactionGif(spec.sources);
        const emojiTag = spec.emoji ? `${spec.emoji} ` : '';
        const payload = buildFunCard({
            header: `### ${emojiTag}**${spec.title}**`,
            body: line,
            imageUrl,
            footer: `${emojis.dot || ''} Requested by ${author.displayName || author.username}`,
            allowedUsers: [author.id, target?.id],
        });
        return respond(source, payload);
    }

    return {
        category: 'fun',
        aliases: spec.aliases || [],
        data: builder,
        execute(interaction, ctx) {
            return run(interaction, ctx, []);
        },
        executePrefix(message, args, ctx) {
            return run(message, ctx, args);
        },
    };
}

async function fetchMeme(fetchImpl = fetch) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetchImpl('https://meme-api.com/gimme', { signal: AbortSignal.timeout(5000) });
        if (!res.ok) continue;
        const data = await res.json();
        if (data?.nsfw || data?.spoiler || !data?.url) continue;
        return data;
    }
    return null;
}

module.exports = {
    API_BUILDERS,
    fetchReactionGif,
    buildFunCard,
    createReactionCommand,
    fetchMeme,
};
