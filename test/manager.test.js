'use strict';

process.env.LEAVE_ON_EMPTY = '1';
process.env.PANEL_REFRESH = '0';
process.env.MAX_QUEUE_SIZE = '5';
const { makeTrack, fakeMember, ids } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client, Collection, GatewayIntentBits, MessageFlags } = require('discord.js');
const { MusicManager } = require('../src/music/manager');
const { route } = require('../src/handlers/interactions');
const { onMessage } = require('../src/handlers/messages');
const { loadCommands, buildAliases } = require('../src/commands');
const stores = require('../src/core/stores');
const views = require('../src/ui/views');

function setup() {
    stores.resetStores();
    const client = new Client({
        intents: [
            GatewayIntentBits.Guilds,
            GatewayIntentBits.GuildVoiceStates,
            GatewayIntentBits.GuildMessages,
            GatewayIntentBits.MessageContent,
        ],
    });
    client.user = { id: ids.bot };
    client.commands = loadCommands();
    client.aliases = buildAliases(client.commands);
    const manager = new MusicManager(client);
    clearInterval(manager.heartbeatTimer);
    // Mark a fake Lavalink node ready so manager.play() does not wait for network.
    manager.kazagumo.shoukaku.nodes.set('Main', { name: 'Main', state: 1, sessionId: 'sess-1' });
    client.music = manager;
    return { client, manager };
}

function fakeChannel() {
    const channel = { id: ids.text, lastMessageId: null, sent: [], deleted: [], isTextBased: () => true, type: 0 };
    let n = 0;
    channel.send = async (payload) => {
        const message = {
            id: `m${++n}`,
            channelId: channel.id,
            payload,
            edits: [],
            edit: async (p) => { message.edits.push(p); return message; },
            delete: async () => { channel.deleted.push(message.id); },
        };
        channel.sent.push(message);
        channel.lastMessageId = message.id;
        return message;
    };
    return channel;
}

function fakePlayer(tracks, textChannel = fakeChannel()) {
    const queue = [...tracks.slice(1)];
    queue.current = tracks[0] || null;
    queue.previous = [];
    queue.add = (item) => {
        const list = Array.isArray(item) ? item : [item];
        for (const t of list) {
            if (!queue.current) queue.current = t;
            else queue.push(t);
        }
    };
    queue.shuffle = () => queue.reverse();
    queue.clear = () => queue.splice(0, queue.length);

    const player = {
        guildId: ids.guild,
        voiceId: ids.voice,
        textId: textChannel.id,
        state: 'CONNECTED',
        queue,
        paused: false,
        playing: Boolean(queue.current),
        loop: 'none',
        volume: 80,
        position: 10_000,
        data: new Map(),
        calls: [],
        shoukaku: {
            node: { name: 'Main' },
            async setFilters() { player.calls.push('filters.set'); },
            async clearFilters() { player.calls.push('filters.clear'); },
        },
        setTextChannel(id) { player.textId = id; },
        pause(v) { player.paused = v; player.playing = !v; player.calls.push(v ? 'pause' : 'resume'); },
        skip() { player.calls.push('skip'); },
        async play() { player.playing = true; player.calls.push('play'); },
        async setVolume(v) { player.volume = v; },
        setLoop(mode) { player.loop = mode; },
        async destroy() { player.state = 'DESTROYED'; player.calls.push('destroy'); },
    };
    return { player, textChannel };
}

test('play() ensures player, resolves Lavalink search, and handles playlists & capacity', async () => {
    const { client, manager } = setup();
    const { player, textChannel } = fakePlayer([]);
    client.channels.cache.set(ids.text, textChannel);

    manager.ensurePlayer = async () => player;
    manager.kazagumo.players.set(ids.guild, player);
    manager.search = async () => ({
        type: 'PLAYLIST',
        playlistName: 'My Playlist',
        tracks: Array.from({ length: 10 }, (_, i) => makeTrack(i + 1)),
    });

    const voiceChannel = { id: ids.voice, guild: { id: ids.guild } };
    const outcome = await manager.play({ voiceChannel, textChannel, member: fakeMember(), query: 'pl' });
    assert.equal(outcome.isPlaylist, true);
    assert.equal(outcome.truncated, true);
    assert.equal(outcome.tracksCount, 5);
    assert.equal(player.queue.current.title, 'Song 1');
    assert.equal(player.queue.length, 4);

    await assert.rejects(
        manager.play({ voiceChannel, textChannel, member: fakeMember(), query: 'extra' }),
        (e) => e.errorCode === 'QUEUE_FULL',
    );
});

test('panel sends once, edits in place when last message, re-posts otherwise, and serializes concurrent sends', async () => {
    const { client, manager } = setup();
    const { player, textChannel } = fakePlayer([makeTrack(1), makeTrack(2)]);
    client.channels.cache.set(ids.text, textChannel);
    client.guilds.cache.set(ids.guild, { id: ids.guild, preferredLocale: 'en-US' });

    await Promise.all([manager.sendPanel(player), manager.sendPanel(player)]);
    assert.equal(textChannel.sent.length, 1);
    assert.ok(textChannel.sent[0].payload.flags & MessageFlags.IsComponentsV2);

    await manager.sendPanel(player);
    assert.equal(textChannel.sent.length, 1);
    assert.equal(textChannel.sent[0].edits.length, 2);

    textChannel.lastMessageId = 'other-message';
    await manager.sendPanel(player);
    assert.equal(textChannel.sent.length, 2);
    assert.deepEqual(textChannel.deleted, ['m1']);
    assert.ok(manager.isCurrentPanel(ids.guild, 'm2'));

    await manager.endPanel(ids.guild, { titleKey: 'musicplayer.queue_completed' });
    assert.equal(manager.state(ids.guild).panel, null);
});

test('empty voice channel: pauses, resumes when someone returns, leaves unless 24/7 is enabled', async () => {
    const { manager } = setup();
    const { player } = fakePlayer([makeTrack(1)]);
    manager.kazagumo.players.set(ids.guild, player);

    const voiceStates = new Collection();
    const guild = { id: ids.guild, members: { me: { voice: { channelId: ids.voice } } }, voiceStates: { cache: voiceStates } };
    voiceStates.set(ids.bot, { id: ids.bot, channelId: ids.voice, member: fakeMember(ids.bot, true) });

    await manager.handleVoiceStateUpdate({ guild }, { guild });
    assert.deepEqual(player.calls, ['pause']);

    voiceStates.set(ids.user, { id: ids.user, channelId: ids.voice, member: fakeMember() });
    await manager.handleVoiceStateUpdate({ guild }, { guild });
    assert.deepEqual(player.calls, ['pause', 'resume']);

    // With 24/7 enabled, empty voice pauses but does not destroy player
    await stores.set247(ids.guild, { voiceId: ids.voice, textId: ids.text });
    voiceStates.delete(ids.user);
    await manager.handleVoiceStateUpdate({ guild }, { guild });
    await new Promise((r) => setTimeout(r, 1150));
    assert.equal(player.state, 'CONNECTED');

    // Without 24/7, empty voice destroys player after LEAVE_ON_EMPTY
    await stores.delete247(ids.guild);
    voiceStates.set(ids.user, { id: ids.user, channelId: ids.voice, member: fakeMember() });
    await manager.handleVoiceStateUpdate({ guild }, { guild });
    voiceStates.delete(ids.user);
    await manager.handleVoiceStateUpdate({ guild }, { guild });
    await new Promise((r) => setTimeout(r, 1150));
    assert.equal(player.state, 'DESTROYED');
});

// ─── Interactions & Prefix Commands ────────────────────────────────────

function fakeInteraction(client, overrides = {}) {
    const replies = [];
    const interaction = {
        client,
        guildId: ids.guild,
        user: { id: ids.user },
        guild: { id: ids.guild, preferredLocale: 'en-US', members: { me: { voice: { channelId: ids.voice } } } },
        member: { id: ids.user, voice: { channel: { id: ids.voice } } },
        memberPermissions: { has: () => false },
        replied: false,
        deferred: false,
        replies,
        inCachedGuild: () => true,
        isChatInputCommand: () => false,
        isAutocomplete: () => false,
        isModalSubmit: () => false,
        isButton: () => true,
        isStringSelectMenu: () => false,
        isFromMessage: () => true,
        reply: async (p) => { interaction.replied = true; replies.push(['reply', p]); },
        update: async (p) => { interaction.replied = true; replies.push(['update', p]); },
        deferUpdate: async () => { interaction.deferred = true; replies.push(['deferUpdate']); },
        deferReply: async () => { interaction.deferred = true; replies.push(['deferReply']); },
        editReply: async (p) => { replies.push(['editReply', p]); },
        followUp: async (p) => { replies.push(['followUp', p]); },
        showModal: async (m) => { replies.push(['modal', m]); },
        ...overrides,
    };
    return interaction;
}

async function withPanel() {
    const { client, manager } = setup();
    const { player, textChannel } = fakePlayer([makeTrack(1), makeTrack(2), makeTrack(3)]);
    client.channels.cache.set(ids.text, textChannel);
    manager.kazagumo.players.set(ids.guild, player);
    await manager.sendPanel(player);
    const message = textChannel.sent[0];
    return { client, manager, player, message };
}

test('panel pause button, old panel handling, voice guard, and volume modal work with Lavalink player', async () => {
    const { client, player, message } = await withPanel();

    const pauseBtn = fakeInteraction(client, { customId: views.ID.pause, message });
    await route(pauseBtn);
    assert.equal(player.paused, true);
    assert.equal(pauseBtn.replies[0][0], 'update');

    const oldBtn = fakeInteraction(client, { customId: views.ID.pause, message: { id: 'old' } });
    await route(oldBtn);
    assert.match(JSON.stringify(oldBtn.replies[0][1].components[0].toJSON()), /Music Ended/);

    const outsider = fakeInteraction(client, {
        customId: views.ID.skip,
        message,
        member: { id: ids.user, voice: { channel: { id: 'other' } } },
    });
    await route(outsider);
    assert.ok(outsider.replies[0][1].flags & MessageFlags.Ephemeral);

    const modalSubmit = fakeInteraction(client, {
        customId: views.ID.volumeModal,
        message,
        isButton: () => false,
        isModalSubmit: () => true,
        fields: { getTextInputValue: () => '45' },
    });
    await route(modalSubmit);
    assert.equal(player.volume, 45);
    assert.equal(modalSubmit.replies[0][0], 'update');
});

test('prefix commands execute for playback, 247, liked songs, and custom guild prefix', async () => {
    const { client, manager } = setup();
    const { player, textChannel } = fakePlayer([makeTrack(1), makeTrack(2)]);
    manager.kazagumo.players.set(ids.guild, player);

    const makeMessage = (content, perms = true) => {
        const sent = [];
        return {
            client,
            content,
            guildId: ids.guild,
            author: { id: ids.user, bot: false },
            guild: { id: ids.guild, preferredLocale: 'en-US', members: { me: { voice: { channelId: ids.voice } } } },
            member: { id: ids.user, voice: { channel: { id: ids.voice } }, permissions: { has: () => perms } },
            channel: textChannel,
            sent,
            reply: async (p) => { sent.push(p); return p; },
        };
    };

    const pauseMsg = makeMessage('.pause');
    await onMessage(pauseMsg);
    assert.equal(player.paused, true);
    assert.ok(pauseMsg.sent.length === 1);
    assert.ok(!(pauseMsg.sent[0].flags & MessageFlags.Ephemeral));

    const likeMsg = makeMessage('.fav');
    await onMessage(likeMsg);
    assert.equal(stores.getLiked(ids.user).length, 1);

    const showLikedMsg = makeMessage('.liked');
    await onMessage(showLikedMsg);
    assert.match(JSON.stringify(showLikedMsg.sent[0].components[0].toJSON()), /Liked Songs/);

    const prefixChangeMsg = makeMessage('.setprefix !');
    await onMessage(prefixChangeMsg);
    assert.equal(stores.guildPrefix(ids.guild), '!');

    const skipWithNewPrefix = makeMessage('!s');
    await onMessage(skipWithNewPrefix);
    assert.ok(player.calls.includes('skip'));
});

test('simultaneous /play calls are serialized per guild', async () => {
    const { manager } = setup();
    const { player, textChannel } = fakePlayer([]);
    let active = 0;
    let maxActive = 0;

    manager.ensurePlayer = async () => {
        manager.kazagumo.players.set(ids.guild, player);
        return player;
    };
    manager.search = async (query) => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 20));
        active--;
        return { type: 'TRACK', tracks: [makeTrack(Number(query))] };
    };

    const voiceChannel = { id: ids.voice, guild: { id: ids.guild } };
    const results = await Promise.all(['1', '2', '3'].map((q) => manager.play({ voiceChannel, textChannel, member: fakeMember(), query: q })));
    assert.equal(maxActive, 1);
    assert.deepEqual(results.map((r) => r.started), [true, false, false]);
    assert.deepEqual(results.map((r) => r.position), [0, 1, 2]);
});
