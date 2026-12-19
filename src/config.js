const fs = require('fs');
const path = require('path');

try {
  require('dotenv').config();
} catch (_) {}

const jsonConfig = path.join(__dirname, 'config.json');

function parseBoolean(value) {
  if (typeof value === "string") {
    value = value.trim().toLowerCase();
  }
  switch (value) {
    case true:
    case "true":
      return true;
    default:
      return false;
  }
}

function loadFileConfig() {
  if (!fs.existsSync(jsonConfig)) {
    return {};
  }

  try {
    delete require.cache[require.resolve(jsonConfig)];
    const parsed = require(jsonConfig);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    console.error("❌ config.json is invalid!", err.message);
    process.exit(1);
  }
}

function parseOwnerIds(envValue, fallback) {
  if (typeof envValue === 'string' && envValue.trim()) {
    const trimmed = envValue.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((id) => String(id).trim()).filter(Boolean);
        }
      } catch (err) {
        console.error("❌ OWNER_ID JSON is invalid!", err.message);
        process.exit(1);
      }
    }
    return trimmed.split(',').map((id) => id.trim()).filter(Boolean);
  }

  if (Array.isArray(fallback)) {
    return fallback.map((id) => String(id).trim()).filter(Boolean);
  }

  if (typeof fallback === 'string' && fallback.trim()) {
    return fallback.split(',').map((id) => id.trim()).filter(Boolean);
  }

  return [];
}

function parseNodes(fallbackNodes) {
  if (process.env.NODES_JSON && process.env.NODES_JSON.trim()) {
    try {
      const parsed = JSON.parse(process.env.NODES_JSON);
      if (!Array.isArray(parsed)) {
        throw new Error("NODES_JSON must be a JSON array");
      }
      return parsed;
    } catch (err) {
      console.error("❌ NODES_JSON is invalid!", err.message);
      process.exit(1);
    }
  }

  if (process.env.LAVALINK_URL || process.env.LAVALINK_HOST) {
    const url = process.env.LAVALINK_URL
      ? process.env.LAVALINK_URL.trim()
      : `${process.env.LAVALINK_HOST.trim()}:${(process.env.LAVALINK_PORT || '2333').trim()}`;

    return [
      {
        name: process.env.LAVALINK_NAME || "Main",
        url,
        auth: process.env.LAVALINK_AUTH || process.env.LAVALINK_PASSWORD || "youshallnotpass",
        secure: parseBoolean(process.env.LAVALINK_SECURE),
      },
    ];
  }

  return Array.isArray(fallbackNodes) ? fallbackNodes : [];
}

const fileConfig = loadFileConfig();

const token = String(
  process.env.DISCORD_TOKEN ||
  process.env.BOT_TOKEN ||
  fileConfig.token ||
  process.env.TOKEN ||
  ""
).trim();

if (!token) {
  console.error("❌ Bot token not found! Create src/config.json or set DISCORD_TOKEN (or TOKEN) in environment variables / .env.");
  process.exit(1);
}

const spotifyId =
  process.env.SPOTIFY_ID ||
  process.env.SPOTIFY_CLIENT_ID ||
  fileConfig.spotifyId ||
  fileConfig.SpotifyID ||
  fileConfig.spotify?.clientId ||
  "";

const spotifySecret =
  process.env.SPOTIFY_SECRET ||
  process.env.SPOTIFY_CLIENT_SECRET ||
  fileConfig.spotifySecret ||
  fileConfig.SpotifySecret ||
  fileConfig.spotify?.clientSecret ||
  "";

function normalizeSecondsTimeout(value, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return num >= 1000 ? Math.max(1, Math.round(num / 1000)) : num;
}

const rawNodeOptions = {
  moveOnDisconnect: true,
  resume: true,
  resumeTimeout: 60,
  resumeByLibrary: true,
  reconnectTries: 500,
  reconnectInterval: 15,
  restTimeout: 60,
  voiceConnectionTimeout: 60,
  userAgent: "Groove",
  ...(fileConfig.node_options || {}),
};

const config = {
  ...fileConfig,
  token,
  prefix: process.env.PREFIX || fileConfig.prefix || ".",
  ownerID: parseOwnerIds(process.env.OWNER_ID || process.env.OWNER_IDS, fileConfig.ownerID),
  SpotifyID: spotifyId,
  SpotifySecret: spotifySecret,
  spotifyId,
  spotifySecret,
  LastFmKey: process.env.LASTFM_KEY || fileConfig.LastFmKey || "",
  LastFmSecret: process.env.LASTFM_SECRET || fileConfig.LastFmSecret || "",
  color: process.env.COLOR || process.env.EMBED_COLOR || fileConfig.color || "#00D4FF",
  logs: process.env.LOGS_CHANNEL || fileConfig.logs || "",
  node_source: process.env.NODE_SOURCE || fileConfig.node_source || "ytsearch",
  links: {
    support: process.env.SUPPORT_URL || fileConfig.links?.support || "",
    invite: process.env.INVITE_URL || fileConfig.links?.invite || "",
    guild: process.env.GUILD_URL || fileConfig.links?.guild || "",
  },
  Webhooks: {
    black: process.env.WEBHOOK_BLACK || fileConfig.Webhooks?.black || "",
    player_create: process.env.WEBHOOK_PLAYER_CREATE || fileConfig.Webhooks?.player_create || "",
    player_delete: process.env.WEBHOOK_PLAYER_DELETE || fileConfig.Webhooks?.player_delete || "",
    guild_join: process.env.WEBHOOK_GUILD_JOIN || fileConfig.Webhooks?.guild_join || "",
    guild_leave: process.env.WEBHOOK_GUILD_LEAVE || fileConfig.Webhooks?.guild_leave || "",
    cmdrun: process.env.WEBHOOK_CMDRUN || fileConfig.Webhooks?.cmdrun || "",
  },
  nodes: parseNodes(fileConfig.nodes),
  node_options: {
    ...rawNodeOptions,
    reconnectInterval: normalizeSecondsTimeout(rawNodeOptions.reconnectInterval, 15),
    restTimeout: normalizeSecondsTimeout(rawNodeOptions.restTimeout, 60),
    voiceConnectionTimeout: normalizeSecondsTimeout(rawNodeOptions.voiceConnectionTimeout, 60),
  },
  parseBoolean,
};

module.exports = config;
