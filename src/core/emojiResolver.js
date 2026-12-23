'use strict';

const emojis = require('../emojis');
const log = require('./logger').createLogger('emojis');

const ORIGINAL_EMOJIS = { ...emojis };

const FALLBACK_ALIASES = {
    check: ['success', 'checked', 'support_tick', 'done'],
    cross: ['error', 'failed', 'sw_cross_1', 'wrong_badge', 'nope'],
    info: ['info', 'hd_exclamation', 'questionmark', 'caution'],
    warn: ['warning', 'warn', 'caution', 'wrong_badge'],
    load: ['loading', 'load'],
    verified: ['verified', 'checked'],
    arrowleft: ['arrow_left', 'previous'],
    arrowright: ['arrow_right', 'arrow_white', 'dotgif', 'dot'],
    dot: ['arrow_right', 'dotgif', 'dot'],
    wickarrow: ['arrow_right', 'radha_arrow', 'dotgif', 'dot'],
    home: ['home'],
    add: ['add', 'add_white'],
    remove: ['remove'],
    del: ['delete'],
    edit: ['edit'],
    search: ['search'],
    log: ['log'],
    duration: ['timer', 'icon_18', 'clock'],
    timer: ['timer', 'clock'],
    lock: ['lock'],
    unlock: ['unlock'],
    hide: ['hide', 'idle'],
    unhide: ['unhide'],
    claim: ['claim', 'owner', 'crown'],
    bump: ['bump'],
    birthday: ['birthday'],
    counter: ['counter'],
    confessUp: ['confess_up'],
    confessDown: ['confess_down'],
    settings: ['settings', 'management', 'tools'],
    pause: ['music_pause', 'pause', 'voice'],
    play: ['music_play', 'play', 'music'],
    playing: ['music_playing', 'music'],
    stop: ['error', 'stop', 'nope'],
    voldown: ['music_volume', 'voldown', 'voice'],
    volup: ['music_volume', 'volup', 'voice'],
    skip: ['music_skip', 'skip', 'music'],
    previous: ['music_previous', 'backk', 'previous', 'home'],
    like: ['add', 'heart_attack', 'stars', 'nice'],
    shuffle: ['music_shuffle', 'suffle', 'shuffle', 'music'],
    loop: ['music_loop', 'loop', 'music'],
    barOn: ['music_bar_on'],
    barOff: ['music_bar_off'],
    dance: ['cat_fun', 'ayaandance', 'music'],
    streaming: ['music_playing', '2558streaming', 'music'],
    helpModules: ['help_modules'],
    helpCommands: ['help_commands'],
    helpPrefix: ['help_prefix'],
    hastag: ['help_commands', 'hastag', 'list'],
    catMusic: ['cat_music', 'music'],
    catVoice: ['cat_voice', 'voice'],
    catInfo: ['cat_information', 'info'],
    catUtility: ['cat_utility', 'tools'],
    catFun: ['cat_fun'],
    catImage: ['cat_manipulation'],
    catSocials: ['cat_socials'],
    catServer: ['cat_server'],
    catMod: ['cat_moderation'],
    catSecurity: ['cat_security'],
    catGeneral: ['cat_general', 'home'],
    catEconomy: ['cat_economy'],
    statsOverview: ['stats_overview'],
    statsActivity: ['stats_activity'],
    statsMembership: ['stats_membership'],
    statsMessages: ['stats_messages'],
    premium: ['premium', 'vip', 'stars'],
    premiumBranding: ['premium_branding'],
    premiumServer: ['premium_server'],
    premiumUser: ['premium_user'],
    vip: ['premium', 'vip', 'stars'],
    owner: ['claim', 'owner', 'crown'],
    admin: ['cat_moderation', 'lb_red_admin_badge', 'admin'],
    staff: ['cat_security', 'staff', 'mod'],
    manager: ['settings', 'management', 'tools'],
    developer: ['verified', 'developer_bot', 'dev'],
    idle: ['hide', 'idle', 'clock'],
    gwy: ['cat_economy', 'giveaway', 'giveaways'],
    youtube: ['youtube'],
    spotify: ['spotifys', 'spotify'],
    ytmusic: ['yt', 'youtube'],
    applemusic: ['3265applemusic', 'apple'],
    deezer: ['43884deezer', 'deezer'],
    jiosaavn: ['jio', 'jiosaavn'],
    gaana: ['gaana'],
    soundcloud: ['soundcloud', 'soundcloud1'],
    blank: ['blank'],
    dnd: ['4431dndblank'],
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
