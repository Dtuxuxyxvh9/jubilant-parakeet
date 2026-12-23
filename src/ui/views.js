'use strict';

const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    MessageFlags,
    SectionBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    StringSelectMenuBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
} = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const { formatDuration, progressBar, truncate, link, escapeMarkdown, safeUrl } = require('../core/format');

const V2 = MessageFlags.IsComponentsV2;
const EPHEMERAL_V2 = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

const FILTERS = ['bassboost', 'nightcore', 'vaporwave', '3d', 'karaoke', 'echo', 'surround', 'tremolo'];
const FILTER_LABELS = {
    bassboost: 'Bass Boost',
    nightcore: 'Nightcore',
    vaporwave: 'Vaporwave',
    '3d': '8D',
    karaoke: 'Karaoke',
    echo: 'Echo',
    surround: 'Surround',
    tremolo: 'Tremolo',
};

const QUEUE_PAGE_SIZE = 10;
const HELP_PAGE_SIZE = 10;
const LYRICS_PAGE_SIZE = 2800;

const ID = {
    previous: 'm:prev',
    pause: 'm:pause',
    skip: 'm:skip',
    stop: 'm:stop',
    volume: 'm:vol',
    shuffle: 'm:shuffle',
    loop: 'm:loop',
    autoplay: 'm:auto',
    queue: 'm:queue',
    lyrics: 'm:lyrics',
    filter: 'm:filter',
    volumeModal: 'm:volmodal',
    volumeInput: 'volume',
    queuePage: 'q:',
    lyricsPage: 'ly:',
    likedPage: 'lk:',
    search: 's:',
    language: 'lang:set',
    helpCategory: 'hc:',
    helpPage: 'hp:',
};

const CUSTOM_EMOJI_PREFIX = /^<a?:\w+:\d+>/;

const SOURCE_EMOJI_KEYS = {
    youtube: 'youtube',
    youtubemusic: 'ytmusic',
    youtube_music: 'ytmusic',
    spotify: 'spotify',
    soundcloud: 'soundcloud',
    applemusic: 'applemusic',
    'apple music': 'applemusic',
    deezer: 'deezer',
    jiosaavn: 'jiosaavn',
    'jio saavn': 'jiosaavn',
    gaana: 'gaana',
};

const withEmoji = (emoji, textValue) => (emoji ? `${emoji} ${textValue}` : textValue);

function sourceEmoji(song) {
    const source = String(song?.source || '').toLowerCase();
    if (source === 'youtube' && String(song?.url || '').includes('music.youtube.com')) {
        return emojis.ytmusic || emojis.youtube || '';
    }
    const key = SOURCE_EMOJI_KEYS[source];
    return (key && emojis[key]) || emojis.streaming || emojis.dot || '';
}

const text = (content) => new TextDisplayBuilder().setContent(content);
const separator = (large = false) => new SeparatorBuilder()
    .setDivider(true)
    .setSpacing(large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);
const container = (color = config.bot.color) => new ContainerBuilder().setAccentColor(color);
const button = (customId, label, style = ButtonStyle.Secondary, emoji = null) => {
    const builder = new ButtonBuilder()
        .setCustomId(customId)
        .setLabel(truncate(label, 80))
        .setStyle(style);
    if (emoji) builder.setEmoji(emoji);
    return builder;
};
const row = (...components) => new ActionRowBuilder().addComponents(...components);

/**
 * Section with a thumbnail when a valid image URL exists, plain text otherwise.
 */
function headline(c, content, thumbnail) {
    const image = safeUrl(thumbnail);
    if (image) {
        c.addSectionComponents(new SectionBuilder()
            .addTextDisplayComponents(text(content))
            .setThumbnailAccessory(new ThumbnailBuilder().setURL(image)));
    } else {
        c.addTextDisplayComponents(text(content));
    }
}

/**
 * A short status message (ephemeral by default).
 */
function notice(message, { ephemeral = true, color, emoji = null } = {}) {
    const body = String(message ?? '');
    const content = emoji && !CUSTOM_EMOJI_PREFIX.test(body) ? `${emoji} ${body}` : body;
    return {
        components: [container(color).addTextDisplayComponents(text(truncate(content, 3900)))],
        flags: ephemeral ? EPHEMERAL_V2 : V2,
        allowedMentions: { parse: [] },
    };
}

const LOOP_KEYS = ['buttons.loop_off', 'buttons.loop_track', 'buttons.loop_queue'];

function loopLabel(t, mode) {
    return t(LOOP_KEYS[mode] || LOOP_KEYS[0]);
}

function filterLabel(t, name) {
    return name ? FILTER_LABELS[name] || name : t('ui.filter_none');
}

function requesterLine(t, song) {
    const user = song.user || song.member?.user;
    if (!user || user.bot) return t('ui.autoplay_added');
    return `${t('commands.nowplaying.requested_by')}: <@${user.id}>`;
}

/**
 * The now-playing panel. `state` is a plain object so it can be tested without Discord.
 */
function playerPanel(t, state) {
    const { song, paused, currentTime = 0, volume, repeatMode = 0, autoplay = false, filter = null, upcoming = [], upcomingDuration = 0 } = state;
    const c = container();

    const status = withEmoji(paused ? emojis.pause : emojis.playing, paused ? t('commands.nowplaying.status_paused') : t('commands.nowplaying.title'));
    const durationText = withEmoji(emojis.duration, song.isLive ? t('ui.live') : formatDuration(song.duration));
    const meta = [
        song.uploader?.name ? escapeMarkdown(truncate(song.uploader.name, 60)) : null,
        durationText,
    ].filter(Boolean).join(' · ');
    headline(c, `-# ${status}\n### ${withEmoji(sourceEmoji(song), link(song.name, song.url, 90))}\n${meta}`, song.thumbnail);

    if (!song.isLive && song.duration > 0) {
        const position = Math.min(currentTime, song.duration);
        c.addTextDisplayComponents(text(`\`${formatDuration(position)}\` ${progressBar(position, song.duration)} \`${formatDuration(song.duration)}\``));
    }

    const details = [
        requesterLine(t, song),
        withEmoji(volume === 0 ? emojis.voldown : emojis.volup, t('commands.nowplaying.volume', { volume })),
        withEmoji(emojis.loop, loopLabel(t, repeatMode)),
        withEmoji(emojis.playing, autoplay ? t('buttons.autoplay_on') : t('buttons.autoplay_off')),
        filter ? withEmoji(emojis.settings, t('ui.filter', { filter: filterLabel(t, filter) })) : null,
    ].filter(Boolean);
    c.addTextDisplayComponents(text(`-# ${details.join(' · ')}`));
    if (song.fallbackFrom) c.addTextDisplayComponents(text(`-# ${withEmoji(emojis.info, t('ui.fallback_soundcloud'))}`));

    const next = upcoming[0];
    const queueLine = next
        ? `${withEmoji(emojis.arrowright, `${t('commands.nowplaying.next_song')}: ${withEmoji(sourceEmoji(next), link(next.name, next.url, 70))}`)}\n-# ${t('commands.nowplaying.footer_more_songs', { count: upcoming.length })} · ${withEmoji(emojis.duration, formatDuration(upcomingDuration))}`
        : `-# ${withEmoji(emojis.info, t('commands.nowplaying.footer_no_songs'))}`;
    c.addTextDisplayComponents(text(queueLine));

    c.addSeparatorComponents(separator());
    c.addActionRowComponents(
        row(
            button(ID.previous, t('ui.previous'), ButtonStyle.Secondary, emojis.previous),
            button(ID.pause, paused ? t('buttons.resume') : t('buttons.pause'), ButtonStyle.Primary, paused ? emojis.play : emojis.pause),
            button(ID.skip, t('buttons.skip'), ButtonStyle.Secondary, emojis.skip),
            button(ID.stop, t('buttons.stop'), ButtonStyle.Danger, emojis.stop),
            button(ID.volume, t('buttons.volume'), ButtonStyle.Secondary, volume === 0 ? emojis.voldown : emojis.volup),
        ),
        row(
            button(ID.shuffle, t('buttons.shuffle'), ButtonStyle.Secondary, emojis.shuffle).setDisabled(upcoming.length < 2),
            button(ID.loop, loopLabel(t, repeatMode), repeatMode ? ButtonStyle.Success : ButtonStyle.Secondary, emojis.loop),
            button(ID.autoplay, autoplay ? t('buttons.autoplay_on') : t('buttons.autoplay_off'), autoplay ? ButtonStyle.Success : ButtonStyle.Secondary, emojis.playing),
            button(ID.queue, t('buttons.queue'), ButtonStyle.Secondary, emojis.catMusic || emojis.hastag),
            button(ID.lyrics, t('buttons.lyrics'), ButtonStyle.Secondary, emojis.log || emojis.info),
        ),
        row(new StringSelectMenuBuilder()
            .setCustomId(ID.filter)
            .setPlaceholder(`${t('ui.filter_placeholder')}: ${filterLabel(t, filter)}`)
            .addOptions(
                { label: t('ui.filter_none'), value: 'none', default: !filter, ...(emojis.settings ? { emoji: emojis.settings } : {}) },
                ...FILTERS.map((name) => ({ label: FILTER_LABELS[name], value: name, default: filter === name, ...(emojis.playing ? { emoji: emojis.playing } : {}) })),
            )),
    );

    return { components: [c], flags: V2, allowedMentions: { parse: [] } };
}

/**
 * Panel after playback ended (queue finished, stopped, disconnected...). No controls.
 */
function endedPanel(t, { title, description, song } = {}) {
    const c = container();
    const lines = [`### ${withEmoji(emojis.pause, title)}`];
    if (description) lines.push(description);
    if (song) lines.push(`-# ${withEmoji(emojis.catMusic, link(song.name, song.url, 90))}`);
    c.addTextDisplayComponents(text(lines.join('\n')));
    return { components: [c], flags: V2, allowedMentions: { parse: [] } };
}

function pager(prefix, page, pages, t) {
    return row(
        button(`${prefix}${page - 1}`, t('ui.back'), ButtonStyle.Secondary, emojis.arrowleft || emojis.previous).setDisabled(page <= 0),
        button(`${prefix}${page + 1}`, t('ui.next'), ButtonStyle.Secondary, emojis.arrowright).setDisabled(page >= pages - 1),
    );
}

/**
 * Paginated queue view.
 */
function queueView(t, { current, upcoming, page = 0 }) {
    const pages = Math.max(1, Math.ceil(upcoming.length / QUEUE_PAGE_SIZE));
    const safePage = Math.min(Math.max(0, page), pages - 1);
    const total = upcoming.reduce((sum, song) => sum + (song.duration || 0), current?.duration || 0);
    const c = container();

    const header = [`### ${withEmoji(emojis.catMusic || emojis.hastag, t('buttons.queue'))}`];
    if (current) header.push(`${withEmoji(emojis.playing || emojis.play, `${t('buttonhandler.now_playing')}: ${withEmoji(sourceEmoji(current), link(current.name, current.url, 80))}`)} · ${withEmoji(emojis.duration, current.isLive ? t('ui.live') : formatDuration(current.duration))}`);
    c.addTextDisplayComponents(text(header.join('\n')));

    if (upcoming.length) {
        const start = safePage * QUEUE_PAGE_SIZE;
        const lines = upcoming.slice(start, start + QUEUE_PAGE_SIZE).map((song, index) =>
            `\`${String(start + index + 1).padStart(2, ' ')}.\` ${withEmoji(sourceEmoji(song), link(song.name, song.url, 70))} · ${song.isLive ? t('ui.live') : formatDuration(song.duration)}`);
        c.addSeparatorComponents(separator());
        c.addTextDisplayComponents(text(`**${withEmoji(emojis.arrowright, t('buttonhandler.upcoming_songs', { count: upcoming.length }))}**\n${lines.join('\n')}`));
    } else {
        c.addTextDisplayComponents(text(`-# ${withEmoji(emojis.info, t('commands.nowplaying.footer_no_songs'))}`));
    }

    c.addTextDisplayComponents(text(`-# ${withEmoji(emojis.counter || emojis.dot, t('buttonhandler.total_songs', { count: upcoming.length + (current ? 1 : 0) }))} · ${withEmoji(emojis.duration, formatDuration(total))} · ${t('ui.page', { page: safePage + 1, pages })}`));
    if (pages > 1) c.addActionRowComponents(pager(ID.queuePage, safePage, pages, t));
    return { components: [c], flags: EPHEMERAL_V2, allowedMentions: { parse: [] } };
}

function splitLyrics(lyrics) {
    const pages = [];
    let current = '';
    for (const paragraph of String(lyrics).split(/\n{2,}/)) {
        const block = paragraph.trim();
        if (!block) continue;
        if (current && current.length + block.length + 2 > LYRICS_PAGE_SIZE) {
            pages.push(current);
            current = '';
        }
        if (block.length > LYRICS_PAGE_SIZE) {
            for (let i = 0; i < block.length; i += LYRICS_PAGE_SIZE) pages.push(block.slice(i, i + LYRICS_PAGE_SIZE));
            continue;
        }
        current = current ? `${current}\n\n${block}` : block;
    }
    if (current) pages.push(current);
    return pages.length ? pages : [''];
}

function lyricsView(t, { title, artist, lyrics, source, token, page = 0 }) {
    const pages = splitLyrics(lyrics);
    const safePage = Math.min(Math.max(0, page), pages.length - 1);
    const c = container();
    const subtitle = [escapeMarkdown(truncate(title, 80)), artist ? escapeMarkdown(truncate(artist, 60)) : null].filter(Boolean).join(' · ');
    c.addTextDisplayComponents(text(`### ${withEmoji(emojis.log || emojis.info, t('buttonhandler.lyrics_title'))}\n-# ${subtitle}`));
    c.addSeparatorComponents(separator());
    c.addTextDisplayComponents(text(escapeMarkdown(pages[safePage]).replace(/^([#-])/gm, '\\$1')));
    const footer = [source ? `${source}` : null, pages.length > 1 ? t('ui.page', { page: safePage + 1, pages: pages.length }) : null].filter(Boolean);
    if (footer.length) c.addTextDisplayComponents(text(`-# ${withEmoji(emojis.info, footer.join(' · '))}`));
    if (pages.length > 1 && token) c.addActionRowComponents(pager(`${ID.lyricsPage}${token}:`, safePage, pages.length, t));
    return { components: [c], flags: EPHEMERAL_V2, allowedMentions: { parse: [] } };
}

function searchView(t, { query, results, token }) {
    const c = container();
    const lines = results.map((song, index) =>
        `\`${index + 1}.\` ${withEmoji(sourceEmoji(song), link(song.name, song.url, 70))}\n-# ${[song.uploader?.name ? escapeMarkdown(truncate(song.uploader.name, 40)) : null, song.isLive ? t('ui.live') : formatDuration(song.duration)].filter(Boolean).join(' · ')}`);
    c.addTextDisplayComponents(text(`### ${withEmoji(emojis.search || emojis.youtube, t('commands.search.title', { query: escapeMarkdown(truncate(query, 80)) }))}\n${lines.join('\n')}`));
    c.addSeparatorComponents(separator());
    c.addActionRowComponents(row(new StringSelectMenuBuilder()
        .setCustomId(`${ID.search}${token}`)
        .setPlaceholder(truncate(t('commands.search.select_description'), 150))
        .addOptions(results.map((song, index) => {
            const optEmoji = sourceEmoji(song) || emojis.search;
            return {
                label: truncate(`${index + 1}. ${song.name}`, 100),
                description: truncate([song.uploader?.name, song.isLive ? t('ui.live') : formatDuration(song.duration)].filter(Boolean).join(' · '), 100),
                value: String(index),
                ...(optEmoji ? { emoji: optEmoji } : {}),
            };
        }))));
    return { components: [c], flags: EPHEMERAL_V2, allowedMentions: { parse: [] } };
}

const CATEGORY_GROUPS = [
    'Music & Audio',
    'Community & Fun',
    'Config & Access',
];

const CATEGORY_META = {
    playback: { label: 'Music Playback', emojiKey: 'catMusic', group: 'Music & Audio', summary: 'Play, pause, skip, filters, volume & lyrics' },
    queue: { label: 'Queue Controls', emojiKey: 'shuffle', group: 'Music & Audio', summary: 'View queue, shuffle, move, jump & remove' },
    favourites: { label: 'Liked Songs', emojiKey: 'add', group: 'Music & Audio', summary: 'Save, inspect & replay your favourite tracks' },
    utility: { label: 'Utility & Info', emojiKey: 'catUtility', group: 'Community & Fun', summary: 'Server, user, VC, snipe, banner & broadcast' },
    fun: { label: 'Fun & Social', emojiKey: 'catFun', group: 'Community & Fun', summary: 'Reactions, marry, adopt, ship, hack & posters' },
    afk: { label: 'AFK System', emojiKey: 'hide', group: 'Community & Fun', summary: 'Global/server AFK status & missed ping log' },
    image: { label: 'Image Studio', emojiKey: 'catImage', group: 'Community & Fun', summary: 'HD avatars, random memes & PNG filters' },
    giveaway: { label: 'Giveaways', emojiKey: 'catEconomy', group: 'Community & Fun', summary: 'Start, pause, resume, end, reroll & delete' },
    premium: { label: 'Premium', emojiKey: 'premium', group: 'Config & Access', summary: 'Keys, server slots, plans & claim management' },
    settings: { label: 'Settings & Rules', emojiKey: 'settings', group: 'Config & Access', summary: 'Prefix, language, restrict, disable & bot profile' },
    owner: { label: 'Owner Controls', emojiKey: 'catSecurity', group: 'Config & Access', summary: 'Bot-owner no-prefix access & user blacklist' },
};

function categoryMeta(category) {
    return CATEGORY_META[category] || {
        label: formatCategoryLabel(category),
        emojiKey: 'dot',
        group: 'Other',
        summary: 'Bot commands',
    };
}

function formatCategoryLabel(category) {
    if (!category || category === 'all') return 'All Commands';
    if (category === 'home') return 'Command Center';
    if (category === 'afk') return 'AFK';
    return CATEGORY_META[category]?.label || (category.charAt(0).toUpperCase() + category.slice(1));
}

function helpFooterRows(t, stats, inviteOverride) {
    const rows = [];
    const inviteUrl = inviteOverride || config.bot.invite;
    const links = [
        config.bot.supportServer && [t('commands.help.button_support'), config.bot.supportServer, emojis.info],
        config.bot.website && [t('commands.help.button_website'), config.bot.website, emojis.arrowright],
        inviteUrl && [t('ui.invite'), inviteUrl, emojis.add],
    ].filter((item) => item && safeUrl(item[1]));

    const footerBlocks = [];
    if (stats) {
        footerBlocks.push(text(`-# ${withEmoji(emojis.statsActivity || emojis.streaming, [
            t('commands.help.stats_servers', { count: stats.servers }),
            t('commands.help.stats_active', { count: stats.active }),
            t('commands.help.stats_uptime', { time: stats.uptime }),
            `${stats.ping} ms`,
        ].join(' · '))}`));
    }
    if (links.length) {
        rows.push(row(...links.map(([label, url, emoji]) => {
            const btn = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);
            if (emoji) btn.setEmoji(emoji);
            return btn;
        })));
    }
    return { footerBlocks, linkRows: rows };
}

function buildCategorySelect(commands, categories, activeCategory) {
    const menuOptions = [
        {
            label: 'Overview Dashboard',
            description: `Browse ${categories.length} modules (${commands.length} total commands)`,
            value: 'home',
            default: activeCategory === 'home',
            ...(emojis.home || emojis.developer ? { emoji: emojis.home || emojis.developer } : {}),
        },
        {
            label: `All Commands (${commands.length})`,
            description: 'Browse every command in alphabetical pages',
            value: 'all',
            default: activeCategory === 'all',
            ...(emojis.helpCommands || emojis.hastag ? { emoji: emojis.helpCommands || emojis.hastag } : {}),
        },
        ...categories.slice(0, 23).map((cat) => {
            const meta = categoryMeta(cat);
            const count = commands.filter((cmd) => cmd.category === cat).length;
            const icon = emojis[meta.emojiKey] || emojis.dot;
            return {
                label: truncate(`${meta.label} (${count})`, 100),
                description: truncate(meta.summary, 100),
                value: cat,
                default: activeCategory === cat,
                ...(icon ? { emoji: icon } : {}),
            };
        }),
    ];

    return row(new StringSelectMenuBuilder()
        .setCustomId(ID.helpCategory)
        .setPlaceholder(`Module: ${formatCategoryLabel(activeCategory)}`)
        .addOptions(menuOptions));
}

function formatCommandEntry(cmd) {
    const tag = cmd.id ? `</${cmd.name}:${cmd.id}>` : `\`/${cmd.name}\``;
    const aliasText = cmd.aliases?.length
        ? ` · ${cmd.aliases.slice(0, 3).map((a) => `\`${a}\``).join(', ')}`
        : '';
    const desc = truncate(cmd.description || '', 78);
    return `> ${withEmoji(emojis.arrowright, `${tag}${aliasText}`)}\n> -# ${desc}`;
}

function helpView(t, { commands, stats, prefix, category = null, page = 0, botAvatar = null, botName = 'Auralis', invite = null }) {
    const categories = [...new Set(commands.map((cmd) => cmd.category).filter(Boolean))];
    const hasCategories = categories.length > 1;
    const defaultCategory = hasCategories ? 'home' : 'all';
    const requested = category || defaultCategory;
    const activeCategory = requested === 'home' && hasCategories
        ? 'home'
        : (requested !== 'all' && categories.includes(requested) ? requested : (requested === 'all' ? 'all' : defaultCategory));

    const c = container();
    const p = prefix || config.bot.prefix || '.';

    if (activeCategory === 'home') {
        const pingText = stats ? ` · ${withEmoji(emojis.statsActivity, `**Ping:** \`${stats.ping}ms\``)}` : '';
        headline(
            c,
            `### ${withEmoji(emojis.home || emojis.developer, `${escapeMarkdown(truncate(botName, 40))} — Command Center`)}\n`
            + `${withEmoji(emojis.helpPrefix || emojis.dot, `**Prefix:** \`${p}\``)} · ${withEmoji(emojis.helpCommands || emojis.hastag, `**Commands:** \`${commands.length}\``)}${pingText}\n`
            + `-# Select a category from the menu below, or run \`${p}help <command>\` for detailed usage.`,
            botAvatar,
        );

        for (const groupName of CATEGORY_GROUPS) {
            const groupCats = categories.filter((cat) => categoryMeta(cat).group === groupName);
            if (!groupCats.length) continue;
            c.addSeparatorComponents(separator());
            const lines = groupCats.map((cat) => {
                const meta = categoryMeta(cat);
                const list = commands.filter((cmd) => cmd.category === cat);
                const preview = list.slice(0, 5).map((cmd) => `\`${cmd.name}\``).join(', ');
                const extra = list.length > 5 ? `, +${list.length - 5}` : '';
                const icon = emojis[meta.emojiKey] || emojis.dot;
                return `${withEmoji(icon, `**${meta.label}** \`[${list.length}]\``)}\n> ${preview}${extra}`;
            });
            c.addTextDisplayComponents(text(`**${withEmoji(emojis.helpModules || emojis.wickarrow, groupName)}**\n${lines.join('\n')}`));
        }

        const otherCats = categories.filter((cat) => !CATEGORY_GROUPS.includes(categoryMeta(cat).group));
        if (otherCats.length) {
            c.addSeparatorComponents(separator());
            const lines = otherCats.map((cat) => {
                const meta = categoryMeta(cat);
                const list = commands.filter((cmd) => cmd.category === cat);
                return `${withEmoji(emojis[meta.emojiKey] || emojis.dot, `**${meta.label}** \`[${list.length}]\``)} — ${list.slice(0, 4).map((cmd) => `\`${cmd.name}\``).join(', ')}`;
            });
            c.addTextDisplayComponents(text(lines.join('\n')));
        }

        c.addActionRowComponents(buildCategorySelect(commands, categories, 'home'));
    } else {
        const filtered = activeCategory === 'all' ? commands : commands.filter((cmd) => cmd.category === activeCategory);
        const pages = Math.max(1, Math.ceil(filtered.length / HELP_PAGE_SIZE));
        const safePage = Math.min(Math.max(0, page), pages - 1);
        const slice = filtered.slice(safePage * HELP_PAGE_SIZE, (safePage + 1) * HELP_PAGE_SIZE);

        const meta = categoryMeta(activeCategory);
        const catEmoji = activeCategory === 'all' ? (emojis.helpCommands || emojis.hastag) : (emojis[meta.emojiKey] || emojis.developer);
        const title = activeCategory === 'all' ? t('commands.help.commands_title') : meta.label;
        const subtitle = activeCategory === 'all'
            ? `Prefix: \`${p}\` · Slash: \`/\` · Total: \`${filtered.length}\``
            : `${meta.summary} · \`${filtered.length}\` command${filtered.length === 1 ? '' : 's'}`;

        headline(
            c,
            `### ${withEmoji(catEmoji, `${title} [${filtered.length}]`)}\n-# ${subtitle} · ${t('ui.page', { page: safePage + 1, pages })}`,
            botAvatar,
        );
        c.addSeparatorComponents(separator());

        const bodyLines = slice.map((cmd) => formatCommandEntry(cmd)).join('\n');
        c.addTextDisplayComponents(text(bodyLines || `-# ${t('commands.nowplaying.footer_no_songs')}`));

        if (hasCategories) {
            c.addActionRowComponents(buildCategorySelect(commands, categories, activeCategory));
        }

        const navButtons = [];
        if (hasCategories) {
            navButtons.push(button(`${ID.helpPage}home:0`, 'Overview', ButtonStyle.Secondary, emojis.home || emojis.developer));
        }
        if (pages > 1) {
            navButtons.push(
                button(`${ID.helpPage}${activeCategory}:${safePage - 1}`, t('ui.back'), ButtonStyle.Secondary, emojis.arrowleft || emojis.previous).setDisabled(safePage <= 0),
                button(`${ID.helpPage}${activeCategory}:${safePage + 1}`, t('ui.next'), ButtonStyle.Secondary, emojis.arrowright).setDisabled(safePage >= pages - 1),
            );
        }
        if (navButtons.length) c.addActionRowComponents(row(...navButtons));
    }

    const { footerBlocks, linkRows } = helpFooterRows(t, stats, invite);
    if (footerBlocks.length) {
        c.addSeparatorComponents(separator());
        footerBlocks.forEach((b) => c.addTextDisplayComponents(b));
    }
    linkRows.forEach((r) => c.addActionRowComponents(r));

    return { components: [c], flags: EPHEMERAL_V2, allowedMentions: { parse: [] } };
}

function commandDetailView(t, { command, id, prefix = '.', botAvatar = null }) {
    const p = prefix || '.';
    const meta = categoryMeta(command.category);
    const catEmoji = emojis[meta.emojiKey] || emojis.developer;
    const mention = id ? `</${command.name}:${id}>` : `\`/${command.name}\``;
    const aliases = command.aliases?.length ? command.aliases.map((a) => `\`${a}\``).join(', ') : 'None';

    const c = container();
    headline(
        c,
        `### ${withEmoji(catEmoji, `Command — /${command.name}`)}\n`
        + `${command.description || 'No description.'}\n`
        + `-# Category: **${meta.label}**`,
        botAvatar,
    );
    c.addSeparatorComponents(separator());

    const optionLines = (command.options || []).map((opt) => {
        if (opt.type === 1) {
            const subOpts = (opt.options || []).map((s) => (s.required ? `<${s.name}>` : `[${s.name}]`)).join(' ');
            return `> ${withEmoji(emojis.arrowright, `\`${p}${command.name} ${opt.name}${subOpts ? ` ${subOpts}` : ''}\``)} — ${opt.description}`;
        }
        return `> ${withEmoji(emojis.dot, `\`${opt.required ? `<${opt.name}>` : `[${opt.name}]`}\``)} — ${opt.description}`;
    });

    const details = [
        `${withEmoji(emojis.helpCommands || emojis.arrowright, `**Slash:** ${mention}`)}`,
        `${withEmoji(emojis.helpPrefix || emojis.arrowright, `**Prefix:** \`${p}${command.name}\``)}`,
        `${withEmoji(emojis.info, `**Aliases:** ${aliases}`)}`,
    ];
    if (command.category === 'owner') {
        details.push(`${withEmoji(emojis.claim || emojis.owner, '**Access:** Bot Owner Only')}`);
    } else if (command.defaultMemberPermissions) {
        details.push(`${withEmoji(emojis.catSecurity || emojis.admin, '**Required Permission:** Elevated Staff Permission')}`);
    }

    c.addTextDisplayComponents(text(details.join('\n')));

    if (optionLines.length) {
        c.addSeparatorComponents(separator());
        c.addTextDisplayComponents(text(`**${withEmoji(emojis.settings || emojis.hastag, 'Arguments & Subcommands')}**\n${optionLines.slice(0, 10).join('\n')}`));
    }

    c.addActionRowComponents(row(
        button(`${ID.helpPage}${command.category || 'home'}:0`, `All ${meta.label}`, ButtonStyle.Primary, catEmoji),
        button(`${ID.helpPage}home:0`, 'Overview', ButtonStyle.Secondary, emojis.home || emojis.developer),
    ));

    return { components: [c], flags: EPHEMERAL_V2, allowedMentions: { parse: [] } };
}

function likedView(t, { songs, userId, page = 0 }) {
    const pages = Math.max(1, Math.ceil(songs.length / QUEUE_PAGE_SIZE));
    const safePage = Math.min(Math.max(0, page), pages - 1);
    const c = container();

    c.addTextDisplayComponents(text(`### ${withEmoji(emojis.add || emojis.like, 'Liked Songs')}`));
    if (songs.length) {
        const start = safePage * QUEUE_PAGE_SIZE;
        const lines = songs.slice(start, start + QUEUE_PAGE_SIZE).map((song, index) => {
            const durSec = song.duration > 10_000 ? Math.floor(song.duration / 1000) : Math.floor(song.duration || 0);
            const durText = durSec > 0 ? formatDuration(durSec) : t('ui.live');
            return `\`${String(start + index + 1).padStart(2, ' ')}.\` ${withEmoji(sourceEmoji(song), link(song.title, song.url, 70))} · ${durText}`;
        });
        c.addSeparatorComponents(separator());
        c.addTextDisplayComponents(text(lines.join('\n')));
    } else {
        c.addTextDisplayComponents(text(`-# ${withEmoji(emojis.info, 'No liked songs yet.')}`));
    }

    c.addTextDisplayComponents(text(`-# ${withEmoji(emojis.counter || emojis.dot, t('buttonhandler.total_songs', { count: songs.length }))} · ${t('ui.page', { page: safePage + 1, pages })}`));
    if (pages > 1 && userId) c.addActionRowComponents(pager(`${ID.likedPage}${userId}:`, safePage, pages, t));
    return { components: [c], flags: EPHEMERAL_V2, allowedMentions: { parse: [] } };
}

function languageView(t, { languages, current }) {
    const c = container();
    const currentName = languages.find((lang) => lang.code === current)?.name || current;
    c.addTextDisplayComponents(text(`### ${withEmoji(emojis.settings || emojis.info, t('commands.language.title'))}\n${withEmoji(emojis.info, `${t('commands.language.current')}: **${currentName}**`)}`));
    c.addActionRowComponents(row(new StringSelectMenuBuilder()
        .setCustomId(ID.language)
        .setPlaceholder(truncate(t('commands.language.select'), 150))
        .addOptions(languages.slice(0, 25).map((lang) => ({ label: lang.name, value: lang.code, default: lang.code === current, ...(emojis.settings ? { emoji: emojis.settings } : {}) })))));
    return { components: [c], flags: EPHEMERAL_V2, allowedMentions: { parse: [] } };
}

module.exports = {
    ID,
    FILTERS,
    FILTER_LABELS,
    V2,
    EPHEMERAL_V2,
    QUEUE_PAGE_SIZE,
    HELP_PAGE_SIZE,
    withEmoji,
    sourceEmoji,
    text,
    separator,
    container,
    button,
    row,
    headline,
    pager,
    notice,
    playerPanel,
    endedPanel,
    queueView,
    lyricsView,
    searchView,
    helpView,
    commandDetailView,
    CATEGORY_META,
    likedView,
    languageView,
    splitLyrics,
    loopLabel,
    filterLabel,
};
