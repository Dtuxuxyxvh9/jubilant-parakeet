'use strict';

const { Kazagumo, Events: KazagumoEvents, Plugins } = require('kazagumo');
const { Connectors } = require('shoukaku');
const SpotifyPlugin = require('kazagumo-spotify');
const { PermissionFlagsBits, RESTJSONErrorCodes } = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const i18n = require('../core/i18n');
const stores = require('../core/stores');
const views = require('../ui/views');
const { errorKey } = require('./errors');
const {
    ResilientRest,
    toKazagumoDefaultEngine,
    normalizeEngine,
    hasAvailableNodes,
    waitForNodeConnection,
    patchKazagumoLoadBalancer,
    attachResilientSearch,
    startHeartbeat,
} = require('./resilient');
const log = require('../core/logger').createLogger('music');

const PANEL_DEBOUNCE_MS = 750;
const LOOP_INDEX = { none: 0, track: 1, queue: 2 };

const DISCORD_GONE = new Set([
    RESTJSONErrorCodes.UnknownMessage,
    RESTJSONErrorCodes.UnknownChannel,
    RESTJSONErrorCodes.MissingAccess,
    RESTJSONErrorCodes.MissingPermissions,
]);

function cleanThumbnail(url) {
    if (!url) return null;
    if (url.includes('i.ytimg.com') || url.includes('img.youtube.com')) {
        const match = url.match(/vi\/([^/]+)\//);
        if (match?.[1]) return `https://i.ytimg.com/vi/${match[1]}/hqdefault.jpg`;
    }
    return url;
}

function toViewSong(track) {
    if (!track) return null;
    return {
        name: track.title || 'Unknown Title',
        url: track.uri || null,
        duration: track.isStream ? 0 : Math.floor((track.length || 0) / 1000),
        isLive: Boolean(track.isStream),
        thumbnail: cleanThumbnail(track.thumbnail),
        uploader: { name: track.author || undefined },
        source: track.sourceName || 'youtube',
        user: track.requester || null,
        fallbackFrom: track.fallbackFrom || null,
    };
}

function extractCoreName(title) {
    return String(title || '')
        .toLowerCase()
        .replace(/\(.*?\)|\[.*?\]/g, '')
        .replace(/\b(official|video|audio|lyric|lyrics|music|song|full|hd|4k|8k|version|remix|edit|remaster)\b/gi, '')
        .replace(/[^a-z0-9\s]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function isSimilarTitle(a, b) {
    const coreA = extractCoreName(a);
    const coreB = extractCoreName(b);
    if (!coreA || !coreB) return coreA === coreB;
    if (coreA === coreB) return true;
    if (coreA.length > 3 && coreB.length > 3 && (coreA.includes(coreB) || coreB.includes(coreA))) return true;
    const wordsA = coreA.split(' ').filter((w) => w.length > 2);
    const wordsB = coreB.split(' ').filter((w) => w.length > 2);
    if (!wordsA.length || !wordsB.length) return coreA === coreB;
    const common = wordsA.filter((w) => wordsB.includes(w));
    return common.length / Math.max(wordsA.length, wordsB.length) > 0.6;
}

class MusicManager {
    constructor(client) {
        this.client = client;
        this.shuttingDown = false;
        this.guilds = new Map();
        this.scRetryGuilds = new Set();
        this.rejoining247 = false;

        patchKazagumoLoadBalancer();

        const plugins = [new Plugins.PlayerMoved(client)];
        if (config.spotify.clientId && config.spotify.clientSecret) {
            plugins.push(new SpotifyPlugin({
                clientId: config.spotify.clientId,
                clientSecret: config.spotify.clientSecret,
                playlistPageLimit: 10,
                albumPageLimit: 10,
                searchLimit: 10,
                searchMarket: 'US',
            }));
        }

        const configuredSource = normalizeEngine(config.lavalink.source) || 'ytsearch';
        const nodeOptions = {
            ...config.lavalink.nodeOptions,
            structures: {
                rest: ResilientRest,
                ...(config.lavalink.nodeOptions?.structures || {}),
            },
        };

        this.kazagumo = new Kazagumo(
            {
                defaultSearchEngine: toKazagumoDefaultEngine(configuredSource),
                plugins,
                send: (guildId, payload) => {
                    const guild = client.guilds.cache.get(guildId);
                    if (guild) guild.shard.send(payload);
                },
            },
            new Connectors.DiscordJS(client),
            config.lavalink.nodes,
            nodeOptions,
        );

        const defaultSearch = this.kazagumo.search.bind(this.kazagumo);
        attachResilientSearch(this.kazagumo, configuredSource, defaultSearch);

        this.heartbeatTimer = startHeartbeat(this.kazagumo);
        this.#bindEvents();
    }

    // ─── Per guild runtime state ───────────────────────────────────────

    state(guildId) {
        let state = this.guilds.get(guildId);
        if (!state) {
            state = {
                panel: null,
                chain: Promise.resolve(),
                playLock: Promise.resolve(),
                debounce: null,
                refresh: null,
                leave: null,
                empty: null,
                pausedForEmpty: false,
            };
            this.guilds.set(guildId, state);
        }
        return state;
    }

    translator(guildId) {
        return i18n.forGuild(this.client.guilds.cache.get(guildId));
    }

    getQueue(guildId) {
        const player = this.kazagumo.players.get(guildId);
        if (!player || player.state === 'DESTROYED' || player.state === 'DESTROYING') return null;
        return player;
    }

    snapshot(player) {
        const upcoming = [...player.queue].map(toViewSong).filter(Boolean);
        return {
            song: toViewSong(player.queue.current),
            paused: Boolean(player.paused),
            currentTime: Math.floor((player.position || 0) / 1000),
            volume: player.volume ?? config.bot.defaultVolume,
            repeatMode: LOOP_INDEX[player.loop || 'none'] ?? 0,
            autoplay: Boolean(player.data.get('autoplay')),
            filter: player.data.get('filter') || null,
            upcoming,
            upcomingDuration: upcoming.reduce((sum, song) => sum + (song.duration || 0), 0),
        };
    }

    panelPayload(player) {
        if (!player?.queue?.current) return null;
        return views.playerPanel(this.translator(player.guildId), this.snapshot(player));
    }

    explainError(error) {
        return errorKey(error);
    }

    // ─── Playing ───────────────────────────────────────────────────────

    async search(query, options = {}) {
        return this.kazagumo.search(query, options);
    }

    async ensurePlayer(voiceChannel, textChannel) {
        const guildId = voiceChannel.guild.id;
        let player = this.getQueue(guildId);
        if (player) {
            if (textChannel?.id && player.textId !== textChannel.id) {
                player.setTextChannel(textChannel.id);
            }
            return player;
        }

        if (this.kazagumo.shoukaku.players.has(guildId)) {
            await this.kazagumo.shoukaku.leaveVoiceChannel(guildId).catch(() => undefined);
            await new Promise((resolve) => setTimeout(resolve, 150));
        }

        player = await this.kazagumo.createPlayer({
            guildId,
            voiceId: voiceChannel.id,
            textId: textChannel?.id || voiceChannel.id,
            volume: config.bot.defaultVolume,
            deaf: true,
        });
        return player;
    }

    async play({ voiceChannel, textChannel, member, query, position = 0, onQueued = null }) {
        const guildId = voiceChannel.guild.id;
        if (this.#remaining(guildId) <= 0) throw this.#queueFull();

        if (!hasAvailableNodes(this.kazagumo)) {
            const connected = await waitForNodeConnection(this.kazagumo, 5000);
            if (!connected) {
                throw Object.assign(new Error('No Lavalink nodes are currently available'), { errorCode: 'LAVALINK_UNAVAILABLE' });
            }
        }

        const startedAt = Date.now();
        return this.#withPlayLock(guildId, async () => {
            const capacity = this.#remaining(guildId);
            if (capacity <= 0) throw this.#queueFull();

            const existing = this.getQueue(guildId);
            const nodeName = existing?.shoukaku?.node?.name;

            const [player, searchResult] = await Promise.all([
                this.ensurePlayer(voiceChannel, textChannel),
                this.search(query, { requester: member.user || member, nodeName }),
            ]);

            if (!searchResult?.tracks?.length) {
                if (!player.queue.current && !player.queue.length && !stores.get247(guildId)) {
                    this.#scheduleLeave(guildId);
                }
                throw Object.assign(new Error('No results found'), { errorCode: 'NO_RESULT' });
            }

            this.#clearLeave(this.state(guildId));

            const isPlaylist = searchResult.type === 'PLAYLIST';
            const started = !player.queue.current && !player.playing && !player.paused;
            let tracks = searchResult.tracks;
            let truncated = false;

            if (isPlaylist) {
                const maxBatch = Math.min(capacity, config.bot.maxPlaylistSize);
                if (tracks.length > maxBatch) {
                    tracks = tracks.slice(0, maxBatch);
                    truncated = true;
                }
            } else {
                tracks = [tracks[0]];
            }

            let addedPosition = 0;
            if (isPlaylist) {
                player.queue.add(tracks);
            } else {
                const track = tracks[0];
                if (!started && position === 1) {
                    player.queue.unshift(track);
                    addedPosition = 1;
                } else {
                    player.queue.add(track);
                    addedPosition = started ? 0 : player.queue.length;
                }
            }

            const first = tracks[0];
            const outcome = {
                isPlaylist,
                playlistName: searchResult.playlistName || 'Playlist',
                tracksCount: tracks.length,
                resolved: toViewSong(first),
                truncated,
                started,
                position: addedPosition,
            };

            const notify = onQueued
                ? Promise.resolve(onQueued(outcome)).catch((error) => log.debug(`Reply failed: ${error.message}`))
                : Promise.resolve();

            if (!player.playing && !player.paused) {
                await Promise.all([notify, player.play()]);
                log.info(`Started "${first.title}" (${first.sourceName}) in ${Date.now() - startedAt}ms`);
            } else {
                await notify;
                this.changed(player);
            }

            return outcome;
        });
    }

    #remaining(guildId) {
        const player = this.getQueue(guildId);
        const total = player ? player.queue.length + (player.queue.current ? 1 : 0) : 0;
        return config.bot.maxQueueSize - total;
    }

    #queueFull() {
        return Object.assign(new Error(`Queue is full (${config.bot.maxQueueSize})`), { errorCode: 'QUEUE_FULL' });
    }

    #withPlayLock(guildId, task) {
        const state = this.state(guildId);
        const run = state.playLock.then(task);
        state.playLock = run.catch(() => undefined);
        return run;
    }

    changed(player, { refresh = true } = {}) {
        if (refresh) this.refreshPanel(player.guildId);
    }

    async destroyPlayer(player) {
        if (!player) return;
        const guildId = player.guildId;
        try {
            if (player.state !== 'DESTROYING' && player.state !== 'DESTROYED') {
                await player.destroy();
            }
        } catch (error) {
            if (error?.status !== 404) {
                log.warn(`Error destroying player in ${guildId}: ${error.message}`);
            }
            this.kazagumo.players.delete(guildId);
            await this.kazagumo.shoukaku.leaveVoiceChannel(guildId).catch(() => undefined);
        }
    }

    // ─── Panel lifecycle ───────────────────────────────────────────────

    #enqueue(guildId, task) {
        const state = this.state(guildId);
        state.chain = state.chain.then(task).catch((error) => log.warn(`Panel update failed in ${guildId}: ${error.message}`));
        return state.chain;
    }

    #forgetPanelOnError(state, error) {
        if (DISCORD_GONE.has(error?.code)) {
            state.panel = null;
            return true;
        }
        return false;
    }

    #textChannelFor(player) {
        if (!player?.textId) return null;
        return this.client.channels.cache.get(player.textId) || null;
    }

    sendPanel(player) {
        return this.#enqueue(player.guildId, async () => {
            const state = this.state(player.guildId);
            const channel = this.#textChannelFor(player);
            if (!channel || !player.queue.current) return;
            const payload = this.panelPayload(player);
            if (!payload) return;

            if (state.panel && state.panel.channelId === channel.id && channel.lastMessageId === state.panel.id) {
                try {
                    await state.panel.edit(payload);
                    return;
                } catch (error) {
                    if (!this.#forgetPanelOnError(state, error)) throw error;
                }
            }
            if (state.panel) {
                const old = state.panel;
                state.panel = null;
                old.delete().catch(() => undefined);
            }
            state.panel = await channel.send(payload);
        });
    }

    refreshPanel(guildId, { immediate = false } = {}) {
        const state = this.state(guildId);
        clearTimeout(state.debounce);
        const run = () => this.#enqueue(guildId, async () => {
            const player = this.getQueue(guildId);
            if (!state.panel || !player || !player.queue.current) return;
            const payload = this.panelPayload(player);
            if (!payload) return;
            try {
                await state.panel.edit(payload);
            } catch (error) {
                if (!this.#forgetPanelOnError(state, error)) throw error;
            }
        });
        if (immediate) return run();
        state.debounce = setTimeout(run, PANEL_DEBOUNCE_MS);
        state.debounce.unref?.();
        return undefined;
    }

    endPanel(guildId, { titleKey, descriptionKey, song } = {}) {
        const state = this.state(guildId);
        clearTimeout(state.debounce);
        this.#stopRefresh(state);
        return this.#enqueue(guildId, async () => {
            if (!state.panel) return;
            const t = this.translator(guildId);
            const panel = state.panel;
            state.panel = null;
            await panel.edit(views.endedPanel(t, {
                title: t(titleKey),
                description: descriptionKey ? t(descriptionKey) : null,
                song,
            })).catch(() => undefined);
        });
    }

    replacePanel(guildId, message) {
        return this.#enqueue(guildId, async () => {
            const state = this.state(guildId);
            clearTimeout(state.debounce);
            const old = state.panel;
            state.panel = message;
            if (old && old.id !== message.id) await old.delete().catch(() => undefined);
        });
    }

    isCurrentPanel(guildId, messageId) {
        return this.state(guildId).panel?.id === messageId;
    }

    adoptPanel(guildId, message) {
        const state = this.state(guildId);
        clearTimeout(state.debounce);
        if (message) state.panel = message;
    }

    #startRefresh(player) {
        const state = this.state(player.guildId);
        this.#stopRefresh(state);
        if (!config.bot.panelRefreshMs) return;
        state.refresh = setInterval(() => {
            const current = this.getQueue(player.guildId);
            if (!current || !current.queue.current) return this.#stopRefresh(state);
            if (!current.paused) this.refreshPanel(player.guildId, { immediate: true });
        }, config.bot.panelRefreshMs);
        state.refresh.unref?.();
    }

    #stopRefresh(state) {
        clearInterval(state.refresh);
        state.refresh = null;
    }

    // ─── Timers & voice state ──────────────────────────────────────────

    #clearLeave(state) {
        clearTimeout(state.leave);
        state.leave = null;
    }

    #scheduleLeave(guildId) {
        const state = this.state(guildId);
        this.#clearLeave(state);
        if (!config.bot.leaveOnFinishMs || stores.get247(guildId)) return;
        state.leave = setTimeout(async () => {
            state.leave = null;
            if (stores.get247(guildId)) return;
            const player = this.getQueue(guildId);
            if (player && !player.queue.current && !player.queue.length && !player.playing) {
                await this.destroyPlayer(player);
            }
        }, config.bot.leaveOnFinishMs);
        state.leave.unref?.();
    }

    listenerCount(guild, channelId = guild.members.me?.voice?.channelId) {
        if (!channelId) return 0;
        return guild.voiceStates.cache.filter((vs) =>
            vs.channelId === channelId && vs.id !== this.client.user.id && !vs.member?.user?.bot).size;
    }

    async handleVoiceStateUpdate(oldState, newState) {
        const guild = newState.guild || oldState.guild;
        const player = this.getQueue(guild.id);
        if (!player || !player.queue.current) return;
        const state = this.state(guild.id);
        const listeners = this.listenerCount(guild, player.voiceId || guild.members.me?.voice?.channelId);

        if (listeners === 0 && !state.empty) {
            if (!player.paused) {
                state.pausedForEmpty = true;
                player.pause(true);
                this.refreshPanel(guild.id);
            }
            if (!stores.get247(guild.id) && config.bot.leaveOnEmptyMs) {
                state.empty = setTimeout(async () => {
                    state.empty = null;
                    const current = this.getQueue(guild.id);
                    if (!current || stores.get247(guild.id) || this.listenerCount(guild, current.voiceId) > 0) return;
                    state.pausedForEmpty = false;
                    await this.endPanel(guild.id, { titleKey: 'musicmanager.playback_ended', descriptionKey: 'ui.left_empty' });
                    await this.destroyPlayer(current);
                }, config.bot.leaveOnEmptyMs);
                state.empty.unref?.();
            }
        } else if (listeners > 0) {
            if (state.empty) {
                clearTimeout(state.empty);
                state.empty = null;
            }
            if (state.pausedForEmpty && player.paused) {
                player.pause(false);
                this.refreshPanel(guild.id);
            }
            state.pausedForEmpty = false;
        }
    }

    // ─── 24/7 reconnect & voice status ─────────────────────────────────

    async updateVoiceStatus(player, statusText) {
        if (!player?.voiceId || player.state === 'DESTROYED') return;
        await this.client.rest.put(`/channels/${player.voiceId}/voice-status`, {
            body: { status: statusText.slice(0, 500) },
        }).catch(() => undefined);
    }

    async restore247() {
        if (this.rejoining247) return;
        this.rejoining247 = true;
        try {
            const entries = stores.getAll247();
            for (const entry of entries) {
                try {
                    if (!entry?.guildId || !entry?.voiceId) continue;
                    if (this.getQueue(entry.guildId) || this.kazagumo.shoukaku.connections.has(entry.guildId)) continue;

                    const guild = this.client.guilds.cache.get(entry.guildId);
                    if (!guild) continue;

                    const voice = await guild.channels.fetch(entry.voiceId).catch(() => null);
                    if (!voice?.isVoiceBased()) {
                        await stores.delete247(entry.guildId);
                        continue;
                    }
                    const me = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
                    const perms = me ? voice.permissionsFor(me) : null;
                    if (!perms?.has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
                        await stores.delete247(entry.guildId);
                        continue;
                    }

                    await this.kazagumo.createPlayer({
                        guildId: entry.guildId,
                        voiceId: entry.voiceId,
                        textId: entry.textId || entry.voiceId,
                        deaf: true,
                        volume: config.bot.defaultVolume,
                    });
                    log.ok(`24/7 reconnected to ${voice.name} in ${guild.name}`);
                    await new Promise((resolve) => setTimeout(resolve, 600));
                } catch (error) {
                    log.warn(`24/7 reconnect failed for ${entry.guildId}: ${error.message}`);
                }
            }
        } finally {
            this.rejoining247 = false;
        }
    }

    // ─── Autoplay helper ───────────────────────────────────────────────

    async #tryAutoplay(player, lastTrack) {
        if (!player.data.get('autoplay') || !lastTrack) return false;
        const history = player.data.get('history') || [];
        const cleanAuthor = String(lastTrack.author || '').replace(/\s*-\s*Topic\s*$/i, '').trim();
        const cleanTitle = String(lastTrack.title || '').replace(/\(.*?\)|\[.*?\]/g, '').trim();
        const textQuery = `${cleanAuthor} ${cleanTitle}`.trim();
        const requester = this.client.user;

        let result = null;
        const isSpotify = lastTrack.sourceName === 'spotify' || lastTrack.uri?.includes('spotify');
        if (isSpotify && lastTrack.identifier) {
            result = await this.search(`sprec:seed_tracks=${lastTrack.identifier}`, { requester }).catch(() => null);
        }

        if (!result?.tracks?.length) {
            const isYouTube = lastTrack.sourceName === 'youtube' || lastTrack.sourceName === 'youtube_music';
            let ytQuery = '';
            if (isYouTube && lastTrack.identifier) {
                ytQuery = `https://www.youtube.com/watch?v=${lastTrack.identifier}&list=RD${lastTrack.identifier}`;
            } else if (textQuery) {
                const ytText = await this.search(`ytsearch:${textQuery}`, { requester }).catch(() => null);
                if (ytText?.tracks?.length) {
                    const id = ytText.tracks[0].identifier;
                    ytQuery = `https://www.youtube.com/watch?v=${id}&list=RD${id}`;
                }
            }
            if (ytQuery) result = await this.search(ytQuery, { requester }).catch(() => null);
            if (!result?.tracks?.length && textQuery) {
                result = await this.search(`scsearch:${textQuery}`, { requester }).catch(() => null);
            }
        }

        if (!result?.tracks?.length) return false;

        let candidates = result.tracks.filter((track) => {
            const inHistory = history.some((h) => h.uri === track.uri || h.identifier === track.identifier || isSimilarTitle(h.title, track.title));
            const isCurrent = track.uri === lastTrack.uri || track.identifier === lastTrack.identifier || isSimilarTitle(track.title, lastTrack.title);
            return !inHistory && !isCurrent;
        });
        if (!candidates.length) candidates = result.tracks.filter((track) => track.identifier !== lastTrack.identifier);
        if (!candidates.length) candidates = result.tracks;

        const nextTrack = candidates[Math.floor(Math.random() * Math.min(candidates.length, 5))];
        if (!nextTrack) return false;

        player.queue.add(nextTrack);
        if (!player.playing && !player.paused) await player.play();
        return true;
    }

    async shutdown() {
        this.shuttingDown = true;
        clearInterval(this.heartbeatTimer);
        for (const state of this.guilds.values()) {
            clearTimeout(state.debounce);
            clearTimeout(state.leave);
            clearTimeout(state.empty);
            clearInterval(state.refresh);
        }
        for (const player of [...this.kazagumo.players.values()]) {
            await this.destroyPlayer(player);
        }
    }

    // ─── Lavalink / Kazagumo events ────────────────────────────────────

    #bindEvents() {
        const s = this.kazagumo.shoukaku;
        s.on('ready', (name) => {
            log.ok(`Lavalink node "${name}" ready`);
            this.restore247().catch((err) => log.warn(`24/7 restore error: ${err.message}`));
        });
        s.on('error', (name, error) => {
            const detail = error?.message || error?.errors?.map((e) => e.message).filter(Boolean).join('; ') || error?.code || String(error);
            log.error(`Lavalink node "${name}" error: ${detail}`);
        });
        s.on('close', (name, code, reason) => log.warn(`Lavalink node "${name}" closed (${code}): ${reason || 'no reason'}`));
        s.on('disconnect', (name, count) => log.warn(`Lavalink node "${name}" disconnected (${count} player(s))`));

        const k = this.kazagumo;
        k.on(KazagumoEvents.PlayerStart, (player, track) => {
            const state = this.state(player.guildId);
            this.#clearLeave(state);
            state.pausedForEmpty = false;
            this.sendPanel(player);
            this.#startRefresh(player);
            if (track?.title) {
                this.updateVoiceStatus(player, `${emojis.dance} Playing **${track.title}**`);
            }
        });

        k.on(KazagumoEvents.PlayerEnd, (player, track) => {
            if (track) {
                const history = player.data.get('history') || [];
                if (!history.length || history.at(-1)?.uri !== track.uri) {
                    history.push({ uri: track.uri, identifier: track.identifier, title: track.title });
                    if (history.length > 20) history.shift();
                    player.data.set('history', history);
                }
                player.data.set('lastTrack', track);
            }
        });

        k.on(KazagumoEvents.PlayerEmpty, async (player) => {
            const lastTrack = player.data.get('lastTrack') || player.queue.previous?.[0];
            if (await this.#tryAutoplay(player, lastTrack).catch(() => false)) return;

            const prefix = stores.guildPrefix(player.guildId);
            this.updateVoiceStatus(player, `use **${prefix}play** to add songs`);
            await this.endPanel(player.guildId, {
                titleKey: 'musicplayer.queue_completed',
                descriptionKey: 'musicplayer.queue_completed_desc',
            });
            this.#scheduleLeave(player.guildId);
        });

        k.on(KazagumoEvents.PlayerException, async (player, reason) => {
            const failed = player.queue.current || player.queue.previous?.[0];
            log.warn(`[${player.guildId}] PlayerException: ${JSON.stringify(reason)}`);

            if (failed && !this.scRetryGuilds.has(player.guildId)) {
                this.scRetryGuilds.add(player.guildId);
                const timer = setTimeout(() => this.scRetryGuilds.delete(player.guildId), 5000);
                timer.unref?.();

                const q = `${failed.author || ''} ${failed.title || ''}`.trim();
                if (q) {
                    const scRes = await this.search(`scsearch:${q}`, {
                        engine: 'scsearch',
                        requester: failed.requester || this.client.user,
                    }).catch(() => null);
                    if (scRes?.tracks?.length) {
                        const fallback = scRes.tracks[0];
                        fallback.fallbackFrom = 'youtube';
                        player.queue.unshift(fallback);
                        if (!player.playing && !player.paused) await player.play().catch(() => undefined);
                        else player.skip();
                        return;
                    }
                }
            }

            const channel = this.#textChannelFor(player);
            if (channel && !this.shuttingDown) {
                const t = this.translator(player.guildId);
                const header = failed ? `${t('musicplayer.track_could_not_play')} **${failed.title}**\n` : '';
                channel.send(views.notice(`${header}${t('errors.stream_failed')}`, { ephemeral: false, emoji: emojis.cross })).catch(() => undefined);
            }
            if (player.queue.length) player.skip();
            else if (!stores.get247(player.guildId)) await this.destroyPlayer(player);
        });

        k.on(KazagumoEvents.PlayerDestroy, (player) => {
            const state = this.state(player.guildId);
            clearTimeout(state.empty);
            clearTimeout(state.leave);
            state.empty = null;
            state.leave = null;
            state.pausedForEmpty = false;
            this.#stopRefresh(state);
            this.endPanel(player.guildId, { titleKey: 'musicmanager.playback_ended' });
        });

        if (config.debug) {
            k.on(KazagumoEvents.Debug, (msg) => log.debug(msg));
        }
    }
}

module.exports = { MusicManager, toViewSong, cleanThumbnail };
