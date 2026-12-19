const { Kazagumo, KazagumoTrack } = require("kazagumo");
const { Connectors, Rest } = require("shoukaku");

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

const DIRECT_PREFIX_REGEX = /^(ytsearch|ytmsearch|spsearch|amsearch|dzsearch|jssearch|gnsearch|scsearch|ytrec|sprec|screc):/i;
const BARE_URL_REGEX = /^(?:www\.|music\.|open\.|m\.)?(?:youtube\.com|youtu\.be|spotify\.com|music\.apple\.com|deezer\.com|soundcloud\.com|jiosaavn\.com|gaana\.com)\//i;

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

function isSessionNotFoundError(err, endpoint = "") {
  if (!err) return false;
  if (err.status === 404) {
    const msg = String(err.message || "").toLowerCase();
    const errorLabel = String(err.error || "").toLowerCase();
    return msg.includes("session not found") || errorLabel.includes("not found") || endpoint.includes("/sessions/");
  }
  return false;
}

/** Shoukaku REST subclass that auto-recovers expired Lavalink sessions on 404 errors. */
class ResilientRest extends Rest {
  constructor(node, options) {
    super(node, options);
    this._isRecovering = false;
    this._recoveryPromise = null;
  }

  async recoverSession() {
    if (this._isRecovering && this._recoveryPromise) {
      return this._recoveryPromise;
    }

    const node = this.node;
    this._isRecovering = true;
    this._recoveryPromise = (async () => {
      try {
        console.warn(`[Music] Dead/expired Lavalink session detected on "${node.name}". Refreshing connection...`);
        node.sessionId = null;
        node.cleanupWebsocket?.();
        node.state = 2; // DISCONNECTING

        const connectPromise = node.connect().catch(() => {});
        const readyPromise = new Promise((resolve) => {
          let timer;
          const cleanup = () => {
            node.removeListener?.("ready", onReady);
            node.removeListener?.("error", onError);
            clearTimeout(timer);
          };
          const onReady = () => { cleanup(); resolve(true); };
          const onError = () => { cleanup(); resolve(false); };
          timer = setTimeout(() => { cleanup(); resolve(false); }, 8000);
          timer.unref?.();
          node.once?.("ready", onReady);
          node.once?.("error", onError);
        });

        await Promise.race([connectPromise, readyPromise]);
        const ok = Boolean(node.sessionId && node.state === 1);
        if (ok) {
          console.log(`[Music] Lavalink session recovered on "${node.name}" (sessionId: ${node.sessionId})`);
        }
        return ok;
      } catch (err) {
        console.error(`[Music] Failed to recover Lavalink session on "${node.name}":`, err);
        return false;
      } finally {
        this._isRecovering = false;
        this._recoveryPromise = null;
      }
    })();

    return this._recoveryPromise;
  }

  async fetch(fetchOptions) {
    try {
      return await super.fetch(fetchOptions);
    } catch (err) {
      if (isSessionNotFoundError(err, fetchOptions?.endpoint || "")) {
        void this.recoverSession();
      }
      throw err;
    }
  }

  async getPlayers() {
    try {
      return await super.getPlayers();
    } catch (err) {
      if (err?.status === 404 || String(err?.message || "").toLowerCase().includes("session not found")) {
        void this.recoverSession();
        return [];
      }
      throw err;
    }
  }

  async getPlayer(guildId) {
    try {
      return await super.getPlayer(guildId);
    } catch (err) {
      if (err?.status === 404) return null;
      throw err;
    }
  }

  async destroyPlayer(guildId) {
    try {
      return await super.destroyPlayer(guildId);
    } catch (err) {
      if (err?.status === 404 || String(err?.message || "").toLowerCase().includes("session not found")) {
        return;
      }
      throw err;
    }
  }

  async updatePlayer(data) {
    const node = this.node;
    if (!this.sessionId || node.state !== 1) {
      await this.recoverSession();
    }

    try {
      return await super.updatePlayer(data);
    } catch (err) {
      if (err?.status === 404 || String(err?.message || "").toLowerCase().includes("session not found")) {
        const recovered = await this.recoverSession();
        if (recovered) {
          return await super.updatePlayer(data);
        }
      }
      throw err;
    }
  }
}

// In-memory load balancer avoids extra /v4/sessions/.../players REST latency on every player/search.
Kazagumo.prototype.getLeastUsedNode = async function (group) {
  const nodes = [...this.shoukaku.nodes.values()];
  const onlineNodes = nodes.filter(
    (node) => node.state === 1 && Boolean(node.sessionId) && (!group || node.group === group)
  );
  if (!onlineNodes.length && group && !nodes.find((x) => x.group === group)) {
    throw new Error(`There is no such group: ${group}`);
  }
  if (!onlineNodes.length) {
    throw new Error(group ? `No nodes are online in ${group}` : "No nodes are online");
  }
  if (onlineNodes.length === 1) return onlineNodes[0];

  const playerCounts = new Map();
  for (const p of this.players.values()) {
    const n = p.shoukaku?.node?.name;
    if (n) playerCounts.set(n, (playerCounts.get(n) || 0) + 1);
  }

  return onlineNodes.reduce((leastNode, currentNode) =>
    (playerCounts.get(currentNode.name) || 0) < (playerCounts.get(leastNode.name) || 0)
      ? currentNode
      : leastNode
  );
};

function startMusicHeartbeat(client, manager) {
  if (client._musicHeartbeatTimer) {
    clearInterval(client._musicHeartbeatTimer);
  }

  const timer = setInterval(async () => {
    if (!manager?.shoukaku?.nodes) return;

    for (const [, node] of manager.shoukaku.nodes) {
      try {
        const ws = node.ws;
        if (!ws || ws.readyState !== 1) {
          if (node.state === 1) {
            if (typeof node.rest?.recoverSession === "function") {
              await node.rest.recoverSession();
            } else {
              node.sessionId = null;
              node.cleanupWebsocket?.();
              node.state = 2;
              node.connect().catch(() => {});
            }
          }
          continue;
        }

        try {
          ws.ping?.();
        } catch { /* ignore */ }

        await node.rest.getLavalinkInfo?.().catch(() => null);
      } catch { /* ignore */ }
    }
  }, 25_000);

  timer.unref?.();
  client._musicHeartbeatTimer = timer;
}

module.exports = function loadPlayerManager(client) {
  const configuredSource = normalizeEngine(client.config.node_source) || "ytsearch";
  const nodeOptions = {
    ...(client.config.node_options || {}),
    structures: {
      rest: ResilientRest,
      ...(client.config.node_options?.structures || {}),
    },
  };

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
    nodeOptions
  );

  manager.searchEngines = searchEngines;

  function resolveTargetNode(nodeName) {
    const nodes = [...this.shoukaku.nodes.values()];
    if (nodeName) {
      const namedNode = this.shoukaku.nodes.get(nodeName);
      if (namedNode && namedNode.state === 1 && namedNode.sessionId !== null) return namedNode;
    }
    return nodes.find((n) => n.state === 1 && n.sessionId)
      || nodes.find((n) => n.state === 1 && n.sessionId !== null)
      || null;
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

  async function resolveSearchQuery(node, rawResolveQuery, requester) {
    const res = await resolveWithTimeout(node, rawResolveQuery);
    if (!isUsableLavalinkResponse(res)) {
      throw new Error(`No results for ${rawResolveQuery}`);
    }
    const processed = processSearchResult.call(this, res, requester);
    if (!processed.tracks.length) {
      throw new Error(`Empty tracks for ${rawResolveQuery}`);
    }
    return processed;
  }

  async function raceYouTubeEngines(node, queryTerm, requester) {
    return Promise.any([
      resolveSearchQuery.call(this, node, `ytsearch:${queryTerm}`, requester),
      resolveSearchQuery.call(this, node, `ytmsearch:${queryTerm}`, requester),
    ]).catch(() => null);
  }

  manager.search = async function (query, options = {}) {
    if (!query || typeof query !== "string") {
      return { type: "SEARCH", tracks: [] };
    }

    const node = resolveTargetNode.call(this, options.nodeName);
    if (!node) return { type: "SEARCH", tracks: [] };

    const stripped = query.trim().replace(/[<>]/g, "");
    if (!stripped) return { type: "SEARCH", tracks: [] };

    if (DIRECT_PREFIX_REGEX.test(stripped)) {
      const res = await resolveWithTimeout(node, stripped);
      if (isUsableLavalinkResponse(res)) {
        return processSearchResult.call(this, res, options.requester);
      }
      return { type: "SEARCH", tracks: [] };
    }

    const rawQuery = BARE_URL_REGEX.test(stripped) && !/^https?:\/\//i.test(stripped)
      ? `https://${stripped}`
      : stripped;

    const ytIdRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
    const ytMatch = rawQuery.match(ytIdRegex);
    const videoId = ytMatch ? ytMatch[1] : null;
    const isPlaylistUrl = /[?&]list=/.test(rawQuery);
    const cleanQuery = (videoId && !isPlaylistUrl)
      ? `https://www.youtube.com/watch?v=${videoId}`
      : rawQuery;

    const isUrl = /^https?:\/\//i.test(cleanQuery);
    const isYouTube = cleanQuery.includes("youtube.com") || cleanQuery.includes("youtu.be") || cleanQuery.includes("music.youtube.com");

    if (isYouTube) {
      const urlCandidates = rawQuery !== cleanQuery ? [rawQuery, cleanQuery] : [cleanQuery];
      for (const candidateUrl of urlCandidates) {
        const res = await resolveWithTimeout(node, candidateUrl);
        if (isUsableLavalinkResponse(res)) {
          const result = processSearchResult.call(this, res, options.requester);
          if (result.tracks.length > 0) return result;
        }
      }

      const fallbackTerm = videoId || cleanQuery;
      const raced = await raceYouTubeEngines.call(this, node, fallbackTerm, options.requester);
      if (raced) return raced;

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
    const isDefaultYt = requestedEngine === "ytsearch" || requestedEngine === "ytmsearch";

    if (!isDefaultYt) {
      const preferredQuery = requestedEngine.includes(":") ? cleanQuery : `${requestedEngine}:${cleanQuery}`;
      const preferredRes = await resolveSearchQuery.call(this, node, preferredQuery, options.requester).catch(() => null);
      if (preferredRes) return preferredRes;
    }

    const racedYt = await raceYouTubeEngines.call(this, node, cleanQuery, options.requester);
    if (racedYt) return racedYt;

    if (requestedEngine !== "scsearch") {
      const scRes = await resolveSearchQuery.call(this, node, `scsearch:${cleanQuery}`, options.requester).catch(() => null);
      if (scRes) return scRes;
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

  startMusicHeartbeat(client, manager);
  client.manager = manager;
  return manager;
};
