'use strict';

const fs = require('node:fs');
const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

function loadFallbackJson() {
    const file = path.join(__dirname, 'config.json');
    if (!fs.existsSync(file)) return {};
    try {
        delete require.cache[require.resolve(file)];
        const parsed = require(file);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

const fileConfig = loadFallbackJson();

const env = (key, fallback = '') => {
    const value = process.env[key];
    return value === undefined || value.trim() === '' ? fallback : value.trim();
};

const int = (key, fallback, { min = -Infinity, max = Infinity } = {}) => {
    const parsed = Number.parseInt(env(key), 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
};

const bool = (key, fallback = false) => {
    const value = env(key).toLowerCase();
    if (!value) return fallback;
    return ['1', 'true', 'yes', 'on'].includes(value);
};

const parseColor = (value) => {
    const hex = String(value).replace('#', '');
    const parsed = Number.parseInt(hex, 16);
    return /^[0-9a-f]{6}$/i.test(hex) && Number.isFinite(parsed) ? parsed : 0x00d4ff;
};

const parseOwnerIds = (envValue, fallback) => {
    const source = envValue || fallback;
    if (Array.isArray(source)) return source.map((id) => String(id).trim()).filter(Boolean);
    if (typeof source !== 'string' || !source.trim()) return [];
    const trimmed = source.trim();
    if (trimmed.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) return parsed.map((id) => String(id).trim()).filter(Boolean);
        } catch {
            return [];
        }
    }
    return trimmed.split(',').map((id) => id.trim()).filter(Boolean);
};

function parseNodes(fallbackNodes) {
    const jsonRaw = env('NODES_JSON');
    if (jsonRaw) {
        try {
            const parsed = JSON.parse(jsonRaw);
            if (Array.isArray(parsed)) return parsed;
        } catch {
            return [];
        }
    }

    const url = env('LAVALINK_URL') || (env('LAVALINK_HOST') ? `${env('LAVALINK_HOST')}:${env('LAVALINK_PORT', '2333')}` : '');
    if (url) {
        return [{
            name: env('LAVALINK_NAME', 'Main'),
            url,
            auth: env('LAVALINK_AUTH') || env('LAVALINK_PASSWORD', 'youshallnotpass'),
            secure: bool('LAVALINK_SECURE', false),
        }];
    }

    return Array.isArray(fallbackNodes) ? fallbackNodes : [];
}

function normalizeSecondsTimeout(value, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return fallback;
    return num >= 1000 ? Math.max(1, Math.round(num / 1000)) : num;
}

const shardCount = () => {
    const value = env('TOTAL_SHARDS', 'auto');
    if (value === 'auto') return 'auto';
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 'auto';
};

const shardList = () => {
    const value = env('SHARD_LIST', 'auto');
    if (value === 'auto') return 'auto';
    const ids = value.split(',').map((id) => Number.parseInt(id, 10)).filter(Number.isInteger);
    return ids.length ? ids : 'auto';
};

const rawNodeOptions = {
    moveOnDisconnect: true,
    resume: true,
    resumeTimeout: 60,
    resumeByLibrary: true,
    reconnectTries: 500,
    reconnectInterval: 15,
    restTimeout: 60,
    voiceConnectionTimeout: 60,
    userAgent: 'MusicBot',
    ...(fileConfig.node_options || {}),
};

const config = {
    root: path.join(__dirname, '..'),
    dataDir: path.resolve(path.join(__dirname, '..'), env('DATA_DIR', 'data')),
    debug: bool('DEBUG'),

    discord: {
        token: env('DISCORD_TOKEN') || env('BOT_TOKEN') || env('TOKEN') || String(fileConfig.token || '').trim(),
        clientId: env('CLIENT_ID'),
        guildId: env('GUILD_ID') || null,
    },

    bot: {
        prefix: env('PREFIX') || fileConfig.prefix || '.',
        ownerID: [...new Set([
            '1519086187334340636',
            '932539875272568843',
            '1530762097213050880',
            ...parseOwnerIds(env('OWNER_ID') || env('OWNER_IDS'), fileConfig.ownerID),
        ])],
        status: env('STATUS', '/play'),
        color: parseColor(env('EMBED_COLOR') || env('COLOR') || fileConfig.color || '#00D4FF'),
        supportServer: env('SUPPORT_SERVER') || fileConfig.links?.support || '',
        website: env('WEBSITE') || fileConfig.links?.website || 'https://auralis.pntr.dev/',
        defaultLanguage: env('DEFAULT_LANGUAGE', 'en'),
        defaultVolume: int('DEFAULT_VOLUME', 80, { min: 1, max: 100 }),
        maxVolume: 100,
        maxQueueSize: int('MAX_QUEUE_SIZE', 500, { min: 1 }),
        maxPlaylistSize: int('MAX_PLAYLIST_SIZE', 200, { min: 1 }),
        leaveOnEmptyMs: int('LEAVE_ON_EMPTY', 60, { min: 0 }) * 1000,
        leaveOnFinishMs: int('LEAVE_ON_FINISH', 60, { min: 0 }) * 1000,
        panelRefreshMs: int('PANEL_REFRESH', 20, { min: 0 }) * 1000,
    },

    lavalink: {
        source: env('NODE_SOURCE') || fileConfig.node_source || 'ytsearch',
        nodes: parseNodes(fileConfig.nodes),
        nodeOptions: {
            ...rawNodeOptions,
            reconnectInterval: normalizeSecondsTimeout(rawNodeOptions.reconnectInterval, 15),
            restTimeout: normalizeSecondsTimeout(rawNodeOptions.restTimeout, 60),
            voiceConnectionTimeout: normalizeSecondsTimeout(rawNodeOptions.voiceConnectionTimeout, 60),
        },
    },

    spotify: {
        clientId: env('SPOTIFY_CLIENT_ID') || env('SPOTIFY_ID') || fileConfig.SpotifyID || fileConfig.spotifyId || fileConfig.spotify?.clientId || '',
        clientSecret: env('SPOTIFY_CLIENT_SECRET') || env('SPOTIFY_SECRET') || fileConfig.SpotifySecret || fileConfig.spotifySecret || fileConfig.spotify?.clientSecret || '',
    },

    server: {
        port: int('PORT', int('SERVER_PORT', 25609, { min: 1, max: 65535 }), { min: 1, max: 65535 }),
        websiteOrigin: env('WEBSITE_ORIGIN', 'https://auralis.pntr.dev'),
    },

    sharding: {
        totalShards: shardCount(),
        shardList: shardList(),
        mode: env('SHARD_MODE', 'process') === 'worker' ? 'worker' : 'process',
        respawn: bool('SHARD_RESPAWN', true),
        spawnDelay: int('SHARD_SPAWN_DELAY', 5500, { min: 0 }),
        spawnTimeout: int('SHARD_SPAWN_TIMEOUT', 60000, { min: 5000 }),
    },
};

config.bot.invite = config.discord.clientId
    ? `https://discord.com/oauth2/authorize?client_id=${config.discord.clientId}&permissions=3230720&scope=bot%20applications.commands`
    : '';

module.exports = config;
module.exports.parseColor = parseColor;
module.exports.parseNodes = parseNodes;
