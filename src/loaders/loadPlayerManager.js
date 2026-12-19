const { Kazagumo, KazagumoTrack } = require("kazagumo");
const { Connectors } = require("shoukaku");

const searchEngines = {
  DEEZER: "dzsearch",
  SPOTIFY: "spsearch",
  YOUTUBE: "ytsearch",
  JIO_SAAVAN: "jssearch",
  APPLE_MUSIC: "amsearch",
  YOUTUBE_MUSIC: "ytmsearch",
  GAANA: "gnsearch",
  SOUNDCLOUD: "scsearch"
};

const DIRECT_PREFIX_REGEX = /^(ytsearch|ytmsearch|spsearch|amsearch|dzsearch|jssearch|gnsearch|scsearch|ytrec):/i;
const fallbackEngines = ["ytsearch", "ytmsearch"];

function toKazagumoDefaultEngine(source) {
  if (source === "ytmsearch" || source === "youtube_music") return "youtube_music";
  if (source === "scsearch" || source === "soundcloud") return "soundcloud";
  return "youtube";
}

function normalizeEngine(engineOrSource) {
  if (!engineOrSource || typeof engineOrSource !== "string") return null;
  const cleaned = engineOrSource.trim().replace(/:$/, "");
  if (cleaned === "youtube") return "ytsearch";
  if (cleaned === "youtube_music") return "ytmsearch";
  if (cleaned === "soundcloud") return "scsearch";
  return cleaned || null;
}

module.exports = function loadPlayerManager(client) {
  const configuredSource = normalizeEngine(client.config.node_source) || "ytsearch";

  const manager = new Kazagumo(
    {
      defaultSearchEngine: toKazagumoDefaultEngine(configuredSource),
      send: (guildId, payload) => {
        const guild = client.guilds.cache.get(guildId);
        if (guild) guild.shard.send(payload);
      },
    },
    new Connectors.DiscordJS(client),
    client.config.nodes,
    client.config.node_options
  );

  manager.searchEngines = searchEngines;

  function resolveTargetNode(nodeName) {
    if (nodeName) {
      const namedNode = this.shoukaku.nodes.get(nodeName);
      if (namedNode && namedNode.state === 1) return namedNode;
    }
    return [...this.shoukaku.nodes.values()].find((n) => n.state === 1)
      || [...this.shoukaku.nodes.values()][0];
  }

  function isUsableLavalinkResponse(res) {
    if (!res || !res.loadType) return false;
    const type = String(res.loadType).toUpperCase();
    return type !== "EMPTY" && type !== "ERROR" && type !== "NO_MATCHES";
  }

  function resolveWithTimeout(node, query, timeoutMs = 8000) {
    let timer;
    return Promise.race([
      node.rest.resolve(query).catch(() => null),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
        timer.unref?.();
      }),
    ]).finally(() => clearTimeout(timer));
  }

  manager.search = async function (query, options = {}) {
    if (!query || typeof query !== "string") {
      return { type: "SEARCH", tracks: [] };
    }

    const node = resolveTargetNode.call(this, options.nodeName);
    if (!node) return { type: "SEARCH", tracks: [] };

    const rawQuery = query.trim().replace(/[<>]/g, "");
    if (!rawQuery) return { type: "SEARCH", tracks: [] };

    if (DIRECT_PREFIX_REGEX.test(rawQuery)) {
      const res = await resolveWithTimeout(node, rawQuery);
      if (isUsableLavalinkResponse(res)) {
        return processSearchResult.call(this, res, options.requester);
      }
      return { type: "SEARCH", tracks: [] };
    }

    const ytIdRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
    const ytMatch = rawQuery.match(ytIdRegex);
    const videoId = ytMatch ? ytMatch[1] : null;
    const isPlaylistUrl = /[?&]list=/.test(rawQuery);
    const cleanQuery = (videoId && !isPlaylistUrl)
      ? `https://www.youtube.com/watch?v=${videoId}`
      : rawQuery;

    const isUrl = /^https?:\/\//.test(cleanQuery);
    const isYouTube = cleanQuery.includes("youtube.com") || cleanQuery.includes("youtu.be") || cleanQuery.includes("music.youtube.com");

    if (isYouTube) {
      const strategies = videoId
        ? [...new Set([rawQuery, cleanQuery, `ytsearch:${videoId}`, `ytmsearch:${videoId}`])]
        : [cleanQuery, `ytsearch:${cleanQuery}`, `ytmsearch:${cleanQuery}`];

      for (const q of strategies) {
        const res = await resolveWithTimeout(node, q);
        if (isUsableLavalinkResponse(res)) {
          const result = processSearchResult.call(this, res, options.requester);
          if (result.tracks.length > 0) return result;
        }
      }
      return { type: "SEARCH", tracks: [] };
    }

    if (isUrl) {
      const res = await resolveWithTimeout(node, cleanQuery);
      if (isUsableLavalinkResponse(res)) {
        return processSearchResult.call(this, res, options.requester);
      }
      return { type: "SEARCH", tracks: [] };
    }

    const requestedEngine = normalizeEngine(options.engine || options.source) || "ytsearch";
    const searchEngineList = [...new Set([requestedEngine, ...fallbackEngines].filter(Boolean))];

    for (const engine of searchEngineList) {
      const searchQuery = engine.includes(":") ? cleanQuery : `${engine}:${cleanQuery}`;
      const searchRes = await resolveWithTimeout(node, searchQuery);
      if (isUsableLavalinkResponse(searchRes)) {
        const result = processSearchResult.call(this, searchRes, options.requester);
        if (result.tracks.length > 0) return result;
      }
    }

    return { type: "SEARCH", tracks: [] };
  };

  function processSearchResult(res, requester) {
    if (!res) return { type: "SEARCH", tracks: [] };
    const loadType = res.loadType?.toUpperCase() || '';

    const toTrack = (trackData) => new KazagumoTrack(trackData, requester).setKazagumo(this);

    try {
      if (loadType.includes('TRACK')) {
        const trackData = res.data || (res.tracks ? res.tracks[0] : null);
        if (!trackData) return { type: "SEARCH", tracks: [] };
        return { type: "TRACK", tracks: [toTrack(trackData)] };
      }

      if (loadType.includes('PLAYLIST')) {
        const playlistData = res.data || res;
        const tracks = playlistData.tracks || res.tracks || [];
        const name = playlistData.info?.name || res.playlistInfo?.name || "Unknown Playlist";
        return {
          type: "PLAYLIST",
          playlistName: name,
          tracks: (Array.isArray(tracks) ? tracks : []).map(toTrack)
        };
      }

      if (loadType.includes('SEARCH') || Array.isArray(res.data) || Array.isArray(res.tracks)) {
        let tracks = [];
        if (Array.isArray(res.data)) tracks = res.data;
        else if (res.data?.tracks) tracks = res.data.tracks;
        else if (Array.isArray(res.tracks)) tracks = res.tracks;

        return {
          type: "SEARCH",
          tracks: tracks.map(toTrack)
        };
      }
    } catch (e) {
      console.error("[Music] Result processing error:", e);
    }
    return { type: "SEARCH", tracks: [] };
  }

  manager.on("nodeConnect", (node) => console.log(`[Lavalink] Node "${node.name}" connected.`));
  manager.on("nodeError", (node, error) => console.log(`[Lavalink] Node "${node.name}" error: ${error.message}`));
  manager.on("nodeDisconnect", (node, reason) => console.log(`[Lavalink] Node "${node.name}" disconnected. Reason: ${reason || 'Unknown'}`));

  manager.on("error", (error) => {
    if (error.message?.includes("Connection exist but player not found")) return;
    console.error(`[Kazagumo] Error:`, error);
  });

  manager.shoukaku.on("ready", (name) => console.log(`[Lavalink-Core] ${name} is READY.`));
  manager.shoukaku.on("error", (name, error) => console.log(`[Lavalink-Core] ${name} ERROR: ${error}`));
  manager.shoukaku.on("close", (name, code, reason) => console.log(`[Lavalink-Core] ${name} CLOSED (Code: ${code}, Reason: ${reason})`));

  client.manager = manager;
  return manager;
};
