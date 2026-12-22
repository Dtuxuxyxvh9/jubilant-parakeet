'use strict';

const emojis = require('../emojis');
const log = require('./logger').createLogger('emojis');

const ORIGINAL_EMOJIS = { ...emojis };

const FALLBACK_ALIASES = {
    check: ['support_tick', 'checked', 'success', 'done'],
    cross: ['sw_cross_1', 'failed', 'wrong_badge', 'nope'],
    info: ['hd_exclamation', 'questionmark', 'caution'],
    warn: ['warn', 'caution', 'wrong_badge'],
    dot: ['dotgif', 'dot'],
    load: ['load', 'loading'],
    pause: ['pause', 'voice'],
    play: ['play', 'music'],
    stop: ['stop', 'nope'],
    voldown: ['voldown', 'voice'],
    volup: ['volup', 'voice'],
    skip: ['skip', 'music'],
    previous: ['backk', 'previous', 'home'],
    like: ['heart_attack', 'stars', 'nice'],
    shuffle: ['suffle', 'shuffle', 'music'],
    loop: ['loop', 'music'],
    dance: ['ayaandance', 'music'],
    youtube: ['youtube'],
    spotify: ['spotifys', 'spotify'],
    ytmusic: ['yt', 'youtube'],
    applemusic: ['3265applemusic', 'apple'],
    deezer: ['43884deezer', 'deezer'],
    jiosaavn: ['jio', 'jiosaavn'],
    gaana: ['gaana'],
    soundcloud: ['soundcloud', 'soundcloud1'],
    wickarrow: ['radha_arrow', 'dotgif', 'dot'],
    gwy: ['giveaway', 'giveaways'],
    blank: ['blank'],
    arrowright: ['arrow_white', 'dotgif', 'dot'],
    hastag: ['hastag', 'list'],
    owner: ['owner', 'crown'],
    add: ['add_white', 'music'],
    duration: ['icon_18', 'clock'],
    dnd: ['4431dndblank'],
    idle: ['idle', 'clock'],
    streaming: ['2558streaming', 'music'],
    admin: ['lb_red_admin_badge', 'admin'],
    manager: ['management', 'tools'],
    developer: ['developer_bot', 'dev'],
    staff: ['staff', 'mod'],
    vip: ['vip', 'stars'],
};

function parseCustomEmojiId(raw) {
    return typeof raw === 'string' ? raw.match(/^<a?:\w+:(\d+)>$/)?.[1] || null : null;
}

function formatEmoji(emoji) {
    if (!emoji?.id || !emoji?.name) return '';
    return `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
}

/**
 * Keep every custom emoji in src/emojis.js that the current bot can access (e.g. Auralis Support).
 * If testing with another bot application not in that server, fall back to the bot's own
 * application emojis by semantic name, or omit inaccessible IDs so Discord never renders raw text.
 */
async function resolveBotEmojis(client) {
    const appEmojis = await client.application?.emojis?.fetch?.().catch(() => null);
    const accessibleIds = new Set();
    const byName = new Map();

    const register = (collection) => {
        if (!collection) return;
        for (const emoji of collection.values()) {
            if (!emoji?.id || !emoji?.name) continue;
            accessibleIds.add(emoji.id);
            const key = emoji.name.toLowerCase();
            if (!byName.has(key)) byName.set(key, formatEmoji(emoji));
        }
    };

    register(client.emojis?.cache);
    register(appEmojis || client.application?.emojis?.cache);

    let fallbackCount = 0;
    let clearedCount = 0;

    for (const [key, raw] of Object.entries(ORIGINAL_EMOJIS)) {
        const id = parseCustomEmojiId(raw);
        if (!id || accessibleIds.has(id)) {
            emojis[key] = raw;
            continue;
        }
        const candidates = FALLBACK_ALIASES[key] || [key];
        const match = candidates.map((name) => byName.get(name.toLowerCase())).find(Boolean);
        if (match) {
            emojis[key] = match;
            fallbackCount++;
        } else {
            emojis[key] = '';
            clearedCount++;
        }
    }

    if (fallbackCount || clearedCount) {
        log.warn(`Some emojis in src/emojis.js are not accessible to ${client.user?.tag || 'this bot'}: mapped ${fallbackCount} to application emojis, omitted ${clearedCount} inaccessible.`);
    }
    return { fallbackCount, clearedCount };
}

function resetBotEmojis() {
    Object.assign(emojis, ORIGINAL_EMOJIS);
}

module.exports = { resolveBotEmojis, resetBotEmojis, parseCustomEmojiId, ORIGINAL_EMOJIS };
