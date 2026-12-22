'use strict';

const { Kazagumo, KazagumoTrack } = require('kazagumo');
const { Rest } = require('shoukaku');
const log = require('../core/logger').createLogger('lavalink');

const DIRECT_PREFIX_REGEX = /^(ytsearch|ytmsearch|spsearch|amsearch|dzsearch|jssearch|gnsearch|scsearch|ytrec|sprec|screc):/i;
const BARE_URL_REGEX = /^(?:www\.|music\.|open\.|m\.)?(?:youtube\.com|youtu\.be|spotify\.com|music\.apple\.com|deezer\.com|soundcloud\.com|jiosaavn\.com|gaana\.com)\//i;

function toKazagumoDefaultEngine(source) {
    if (source === 'ytmsearch' || source === 'youtube_music') return 'youtube_music';
    if (source === 'scsearch' || source === 'soundcloud') return 'soundcloud';
    return 'youtube';
}

function normalizeEngine(engineOrSource) {
    if (!engineOrSource || typeof engineOrSource !== 'string') return null;
    const cleaned = engineOrSource.trim().replace(/:$/, '').toLowerCase();
    if (cleaned === 'youtube') return 'ytsearch';
    if (cleaned === 'youtube_music') return 'ytmsearch';
    if (cleaned === 'soundcloud') return 'scsearch';
    return cleaned || null;
}

function isNodeReady(node) {
    return Boolean(node && node.state === 1 && node.sessionId);
}

function hasAvailableNodes(kazagumo) {
    if (!kazagumo?.shoukaku?.nodes) return false;
    return [...kazagumo.shoukaku.nodes.values()].some(isNodeReady);
}

async function waitForNodeConnection(kazagumo, maxWaitMs = 5000) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
        if (hasAvailableNodes(kazagumo)) return true;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
}

function isSessionNotFoundError(err, endpoint = '') {
    if (!err || err.status !== 404) return false;
    const msg = String(err.message || '').toLowerCase();
    const label = String(err.error || '').toLowerCase();
    return msg.includes('session not found') || label.includes('not found') || endpoint.includes('/sessions/');
}

/**
 * Shoukaku REST subclass that automatically recovers expired Lavalink sessions on 404s.
 */
class ResilientRest extends Rest {
    constructor(node, options) {
        super(node, options);
        this._isRecovering = false;
        this._recoveryPromise = null;
    }

    async recoverSession() {
        if (this._isRecovering && this._recoveryPromise) return this._recoveryPromise;

        const node = this.node;
        this._isRecovering = true;
        this._recoveryPromise = (async () => {
            try {
                log.warn(`Expired Lavalink session on "${node.name}", refreshing connection...`);
                node.sessionId = null;
                node.cleanupWebsocket?.();
                node.state = 2; // DISCONNECTING

                const connectPromise = node.connect().catch(() => undefined);
                const readyPromise = new Promise((resolve) => {
                    let timer;
                    const cleanup = () => {
                        node.removeListener?.('ready', onReady);
                        node.removeListener?.('error', onError);
                        clearTimeout(timer);
                    };
                    const onReady = () => { cleanup(); resolve(true); };
                    const onError = () => { cleanup(); resolve(false); };
                    timer = setTimeout(() => { cleanup(); resolve(false); }, 8000);
                    timer.unref?.();
                    node.once?.('ready', onReady);
                    node.once?.('error', onError);
                });

                await Promise.race([connectPromise, readyPromise]);
                const ok = Boolean(node.sessionId && node.state === 1);
                if (ok) log.ok(`Lavalink session recovered on "${node.name}"`);
                return ok;
            } catch (error) {
                log.error(`Failed to recover Lavalink session on "${node.name}": ${error.message}`);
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
            if (isSessionNotFoundError(err, fetchOptions?.endpoint || '')) {
                void this.recoverSession();
            }
            throw err;
        }
    }

    async getPlayers() {
        try {
            return await super.getPlayers();
        } catch (err) {
            if (err?.status === 404 || String(err?.message || '').toLowerCase().includes('session not found')) {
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
            if (err?.status === 404 || String(err?.message || '').toLowerCase().includes('session not found')) return;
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
            if (err?.status === 404 || String(err?.message || '').toLowerCase().includes('session not found')) {
                const recovered = await this.recoverSession();
                if (recovered) return super.updatePlayer(data);
            }
            throw err;
        }
    }
}

function patchKazagumoLoadBalancer() {
    if (Kazagumo.prototype._resilientPatched) return;
    Kazagumo.prototype._resilientPatched = true;
    Kazagumo.prototype.getLeastUsedNode = async function getLeastUsedNode(group) {
        const nodes = [...this.shoukaku.nodes.values()];
        const onlineNodes = nodes.filter(
            (node) => node.state === 1 && Boolean(node.sessionId) && (!group || node.group === group),
        );
        if (!onlineNodes.length && group && !nodes.find((x) => x.group === group)) {
            throw new Error(`There is no such group: ${group}`);
        }
        if (!onlineNodes.length) {
            throw new Error(group ? `No nodes are online in ${group}` : 'No nodes are online');
        }
        if (onlineNodes.length === 1) return onlineNodes[0];

        const playerCounts = new Map();
        for (const player of this.players.values()) {
            const name = player.shoukaku?.node?.name;
            if (name) playerCounts.set(name, (playerCounts.get(name) || 0) + 1);
        }

        return onlineNodes.reduce((least, current) =>
            ((playerCounts.get(current.name) || 0) < (playerCounts.get(least.name) || 0) ? current : least));
    };
}

function isUsableLavalinkResponse(res) {
    if (!res || !res.loadType) return false;
    const type = String(res.loadType).toUpperCase();
    return type !== 'EMPTY' && type !== 'ERROR' && type !== 'NO_MATCHES';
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

function processSearchResult(kazagumo, res, requester) {
    if (!res) return { type: 'SEARCH', tracks: [] };
    const loadType = res.loadType?.toUpperCase() || '';
    const toTrack = (trackData) => new KazagumoTrack(trackData, requester).setKazagumo(kazagumo);

    try {
        if (loadType.includes('TRACK')) {
            const trackData = res.data || (res.tracks ? res.tracks[0] : null);
            if (!trackData) return { type: 'SEARCH', tracks: [] };
            return { type: 'TRACK', tracks: [toTrack(trackData)] };
        }
        if (loadType.includes('PLAYLIST')) {
            const playlistData = res.data || res;
            const tracks = playlistData.tracks || res.tracks || [];
            const name = playlistData.info?.name || res.playlistInfo?.name || 'Playlist';
            return {
                type: 'PLAYLIST',
                playlistName: name,
                tracks: (Array.isArray(tracks) ? tracks : []).map(toTrack),
            };
        }
        if (loadType.includes('SEARCH') || Array.isArray(res.data) || Array.isArray(res.tracks)) {
            let tracks = [];
            if (Array.isArray(res.data)) tracks = res.data;
            else if (res.data?.tracks) tracks = res.data.tracks;
            else if (Array.isArray(res.tracks)) tracks = res.tracks;
            return { type: 'SEARCH', tracks: tracks.map(toTrack) };
        }
    } catch (error) {
        log.warn(`Result processing error: ${error.message}`);
    }
    return { type: 'SEARCH', tracks: [] };
}

function attachResilientSearch(kazagumo, defaultSource = 'ytsearch', fallbackSearch = null) {
    const baseSearch = typeof fallbackSearch === 'function' ? fallbackSearch : kazagumo.search.bind(kazagumo);

    function resolveTargetNode(nodeName) {
        const nodes = [...kazagumo.shoukaku.nodes.values()];
        if (nodeName) {
            const named = kazagumo.shoukaku.nodes.get(nodeName);
            if (named && named.state === 1 && named.sessionId !== null) return named;
        }
        return nodes.find((n) => n.state === 1 && n.sessionId)
            || nodes.find((n) => n.state === 1 && n.sessionId !== null)
            || null;
    }

    async function resolveSearchQuery(node, rawResolveQuery, requester) {
        const res = await resolveWithTimeout(node, rawResolveQuery);
        if (!isUsableLavalinkResponse(res)) throw new Error(`No results for ${rawResolveQuery}`);
        const processed = processSearchResult(kazagumo, res, requester);
        if (!processed.tracks.length) throw new Error(`Empty tracks for ${rawResolveQuery}`);
        return processed;
    }

    async function raceYouTubeEngines(node, queryTerm, requester) {
        return Promise.any([
            resolveSearchQuery(node, `ytsearch:${queryTerm}`, requester),
            resolveSearchQuery(node, `ytmsearch:${queryTerm}`, requester),
        ]).catch(() => null);
    }

    kazagumo.search = async function resilientSearch(query, options = {}) {
        if (!query || typeof query !== 'string') return { type: 'SEARCH', tracks: [] };
        const stripped = query.trim().replace(/[<>]/g, '');
        if (!stripped) return { type: 'SEARCH', tracks: [] };

        // Let Spotify / plugin-handled URLs go through Kazagumo's plugin pipeline when needed.
        if (stripped.includes('spotify.com') && !DIRECT_PREFIX_REGEX.test(stripped)) {
            const spotifyRes = await baseSearch(stripped, options).catch(() => null);
            if (spotifyRes?.tracks?.length) return spotifyRes;
        }

        const node = resolveTargetNode(options.nodeName);
        if (!node) return { type: 'SEARCH', tracks: [] };

        if (DIRECT_PREFIX_REGEX.test(stripped)) {
            const res = await resolveWithTimeout(node, stripped);
            return isUsableLavalinkResponse(res) ? processSearchResult(kazagumo, res, options.requester) : { type: 'SEARCH', tracks: [] };
        }

        const rawQuery = BARE_URL_REGEX.test(stripped) && !/^https?:\/\//i.test(stripped)
            ? `https://${stripped}`
            : stripped;

        const ytMatch = rawQuery.match(/(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?/\s]{11})/);
        const videoId = ytMatch ? ytMatch[1] : null;
        const isPlaylistUrl = /[?&]list=/.test(rawQuery);
        const cleanQuery = videoId && !isPlaylistUrl ? `https://www.youtube.com/watch?v=${videoId}` : rawQuery;

        const isUrl = /^https?:\/\//i.test(cleanQuery);
        const isYouTube = cleanQuery.includes('youtube.com') || cleanQuery.includes('youtu.be') || cleanQuery.includes('music.youtube.com');

        if (isYouTube) {
            const candidates = rawQuery !== cleanQuery ? [rawQuery, cleanQuery] : [cleanQuery];
            for (const candidate of candidates) {
                const res = await resolveWithTimeout(node, candidate);
                if (isUsableLavalinkResponse(res)) {
                    const processed = processSearchResult(kazagumo, res, options.requester);
                    if (processed.tracks.length) return processed;
                }
            }
            const raced = await raceYouTubeEngines(node, videoId || cleanQuery, options.requester);
            return raced || { type: 'SEARCH', tracks: [] };
        }

        if (isUrl) {
            const res = await resolveWithTimeout(node, cleanQuery);
            return isUsableLavalinkResponse(res) ? processSearchResult(kazagumo, res, options.requester) : { type: 'SEARCH', tracks: [] };
        }

        const requestedEngine = normalizeEngine(options.engine || options.source || defaultSource) || 'ytsearch';
        const isDefaultYt = requestedEngine === 'ytsearch' || requestedEngine === 'ytmsearch';

        if (!isDefaultYt) {
            const preferredQuery = requestedEngine.includes(':') ? cleanQuery : `${requestedEngine}:${cleanQuery}`;
            const preferredRes = await resolveSearchQuery(node, preferredQuery, options.requester).catch(() => null);
            if (preferredRes) return preferredRes;
        }

        const racedYt = await raceYouTubeEngines(node, cleanQuery, options.requester);
        if (racedYt) return racedYt;

        if (requestedEngine !== 'scsearch') {
            const scRes = await resolveSearchQuery(node, `scsearch:${cleanQuery}`, options.requester).catch(() => null);
            if (scRes) return scRes;
        }

        return { type: 'SEARCH', tracks: [] };
    };
}

function startHeartbeat(kazagumo) {
    const timer = setInterval(async () => {
        if (!kazagumo?.shoukaku?.nodes) return;
        for (const [, node] of kazagumo.shoukaku.nodes) {
            try {
                const ws = node.ws;
                if (!ws || ws.readyState !== 1) {
                    if (node.state === 1) {
                        if (typeof node.rest?.recoverSession === 'function') {
                            await node.rest.recoverSession();
                        } else {
                            node.sessionId = null;
                            node.cleanupWebsocket?.();
                            node.state = 2;
                            node.connect().catch(() => undefined);
                        }
                    }
                    continue;
                }
                try { ws.ping?.(); } catch {}
                await node.rest.getLavalinkInfo?.().catch(() => null);
            } catch {}
        }
    }, 25_000);
    timer.unref?.();
    return timer;
}

module.exports = {
    ResilientRest,
    toKazagumoDefaultEngine,
    normalizeEngine,
    isNodeReady,
    hasAvailableNodes,
    waitForNodeConnection,
    patchKazagumoLoadBalancer,
    attachResilientSearch,
    processSearchResult,
    startHeartbeat,
};
