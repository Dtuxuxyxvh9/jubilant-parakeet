const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags
} = require('discord.js');

const API_BUILDERS = {
  'nekos.best': {
    url: (ep) => `https://nekos.best/api/v2/${ep}`,
    extract: (data) => data?.results?.[0]?.url || null,
  },
  otakugifs: {
    url: (ep) => `https://api.otakugifs.xyz/gif?reaction=${ep}`,
    extract: (data) => data?.url || null,
  },
  'nekos.life': {
    url: (ep) => `https://nekos.life/api/v2/img/${ep}`,
    extract: (data) => data?.url || null,
  },
};

function pickRandom(item) {
  if (Array.isArray(item)) {
    return item[Math.floor(Math.random() * item.length)];
  }
  return item;
}

/**
 * Resolves an optional target user from args, mention, username search, or reply reference.
 */
async function resolveTargetUser(message, args, client) {
  if (args && args.length > 0) {
    const firstArg = args[0].trim();
    const idMatch = firstArg.match(/^(?:<@!?(\d{17,20})>|(\d{17,20}))$/);
    const candidateId = idMatch ? (idMatch[1] || idMatch[2]) : null;

    if (candidateId) {
      const mentioned = message.mentions?.users?.get(candidateId);
      if (mentioned) return mentioned;
      const fetched = await client.users.fetch(candidateId).catch(() => null);
      if (fetched) return fetched;
    }

    if (message.guild) {
      const query = args.join(' ').trim().toLowerCase();
      if (query) {
        const cached = message.guild.members.cache.find(
          (m) =>
            m.user.username.toLowerCase() === query ||
            m.displayName.toLowerCase() === query ||
            m.user.username.toLowerCase().startsWith(query) ||
            m.displayName.toLowerCase().startsWith(query)
        );
        if (cached) return cached.user;

        const searched = await message.guild.members.fetch({ query, limit: 1 }).catch(() => null);
        const firstMember = searched?.first?.();
        if (firstMember) return firstMember.user;
      }
    }
  }

  if (message.reference?.messageId && message.channel?.messages?.fetch) {
    const refMsg = await message.channel.messages.fetch(message.reference.messageId).catch(() => null);
    if (refMsg?.author) return refMsg.author;
  }

  return null;
}

/**
 * Fetches a reaction GIF URL from ordered fallback endpoints without throwing.
 */
async function fetchReactionGif(sources = []) {
  for (const source of sources) {
    const builder = API_BUILDERS[source.api];
    if (!builder) continue;

    try {
      const res = await fetch(builder.url(source.endpoint), {
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;

      const data = await res.json();
      const imageUrl = builder.extract(data);
      if (typeof imageUrl === 'string' && imageUrl.startsWith('http')) {
        return imageUrl;
      }
    } catch (_) {
      // Try next fallback provider
    }
  }
  return null;
}

/**
 * Builds a Components V2 container matching Groove's command UI style.
 */
function buildFunContainer({ header, body, imageUrl, footer }) {
  const container = new ContainerBuilder();

  if (header) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(header));
    container.addSeparatorComponents(new SeparatorBuilder());
  }

  if (body) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
  }

  if (imageUrl) {
    container.addSeparatorComponents(new SeparatorBuilder());
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(imageUrl))
    );
  }

  if (footer) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footer}`));
  }

  return container;
}

/**
 * Factory for anime/action Fun commands with unified target handling and GIF fallbacks.
 */
function createReactionCommand(spec) {
  return {
    name: spec.name,
    aliases: spec.aliases || [],
    category: 'Fun',
    description: spec.description,
    usage: spec.usage || '[user]',
    example: `${spec.name} @user`,
    cooldown: spec.cooldown || 3,
    args: false,
    userPerms: [],
    botPerms: [],
    owner: false,

    async execute(message, args, client) {
      const author = message.author;
      const target = await resolveTargetUser(message, args, client);

      let line;
      if (!target) {
        line = pickRandom(spec.messages.solo)(author);
      } else if (target.id === author.id) {
        line = pickRandom(spec.messages.self || spec.messages.solo)(author, target);
      } else if (target.id === client.user.id && spec.messages.bot) {
        line = pickRandom(spec.messages.bot)(author, target);
      } else {
        line = pickRandom(spec.messages.target)(author, target);
      }

      const imageUrl = await fetchReactionGif(spec.sources);
      const container = buildFunContainer({
        header: `${spec.emoji} **${spec.title || spec.name.charAt(0).toUpperCase() + spec.name.slice(1)}**`,
        body: line,
        imageUrl,
        footer: `Requested by ${author.displayName || author.username}`,
      });

      const allowedUsers = target && target.id !== author.id ? [author.id, target.id] : [author.id];

      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { users: allowedUsers, repliedUser: false },
      });
    },
  };
}

module.exports = {
  resolveTargetUser,
  fetchReactionGif,
  buildFunContainer,
  createReactionCommand,
};
