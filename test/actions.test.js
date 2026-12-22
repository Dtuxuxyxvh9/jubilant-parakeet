'use strict';

const { makeTrack, ids } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const actions = require('../src/music/actions');
const emojis = require('../src/emojis');
const i18n = require('../src/core/i18n');

const t = (key, vars) => i18n.t('en', key, vars);

function fakePlayer(upcomingCount = 4) {
    const queue = Array.from({ length: upcomingCount }, (_, i) => makeTrack(i + 2));
    queue.current = makeTrack(1);
    queue.previous = [];
    queue.shuffle = () => {
        queue.reverse();
        player.calls.push('shuffle');
    };
    queue.clear = () => {
        queue.splice(0, queue.length);
        player.calls.push('clear');
    };

    const player = {
        guildId: ids.guild,
        queue,
        paused: false,
        playing: true,
        loop: 'none',
        volume: 80,
        data: new Map(),
        calls: [],
        filtersApplied: null,
        shoukaku: {
            async setFilters(payload) { player.filtersApplied = payload; player.calls.push('filters.set'); },
            async clearFilters() { player.filtersApplied = null; player.calls.push('filters.clear'); },
        },
        pause(state) { player.paused = state; player.playing = !state; },
        skip() { player.calls.push('skip'); },
        async play(track, opts) { player.calls.push(`play:${track.title}:${opts?.replaceCurrent}`); },
        getPrevious(remove = false) { return remove ? queue.previous.shift() : queue.previous[0]; },
        async seek(ms) { player.calls.push(`seek:${ms}`); },
        async setVolume(v) { player.volume = v; },
        setLoop(mode) { player.loop = mode; },
    };
    return player;
}

test('pause / resume / toggle use custom emojis', async () => {
    const p = fakePlayer();
    const res1 = await actions.resume(p, t);
    assert.equal(res1.ok, false);
    const res2 = await actions.pause(p, t);
    assert.equal(res2.ok, true);
    assert.equal(res2.emoji, emojis.pause);
    assert.equal((await actions.pause(p, t)).ok, false);
    const res3 = await actions.togglePause(p, t);
    assert.equal(p.paused, false);
    assert.equal(res3.emoji, emojis.play);
});

test('skip and previous only act when possible', async () => {
    const lone = fakePlayer(0);
    assert.equal((await actions.skip(lone, t)).ok, false);
    lone.data.set('autoplay', true);
    assert.equal((await actions.skip(lone, t)).ok, true);

    const p = fakePlayer();
    assert.equal((await actions.previous(p, t)).ok, false);
    p.queue.previous.push(makeTrack(9));
    const prev = await actions.previous(p, t);
    assert.equal(prev.ok, true);
    assert.equal(prev.emoji, emojis.previous);
    assert.match(p.calls.at(-1), /^play:Song 9:false$/);
});

test('loop cycles none -> track -> queue -> none and accepts explicit modes', () => {
    const p = fakePlayer();
    actions.setLoop(p, t);
    assert.equal(p.loop, 'track');
    actions.setLoop(p, t);
    assert.equal(p.loop, 'queue');
    actions.setLoop(p, t);
    assert.equal(p.loop, 'none');
    const explicit = actions.setLoop(p, t, 'queue');
    assert.match(explicit.message, /queue repeat/);
    assert.equal(explicit.emoji, emojis.loop);
});

test('volume validation', async () => {
    const p = fakePlayer();
    assert.equal((await actions.setVolume(p, t, 150)).ok, false);
    assert.equal((await actions.setVolume(p, t, -1)).ok, false);
    assert.equal((await actions.setVolume(p, t, 1.5)).ok, false);
    assert.equal((await actions.setVolume(p, t, NaN)).ok, false);
    const muted = await actions.setVolume(p, t, 0);
    assert.equal(muted.ok, true);
    assert.equal(muted.emoji, emojis.voldown);
    const loud = await actions.setVolume(p, t, 100);
    assert.equal(loud.ok, true);
    assert.equal(loud.emoji, emojis.volup);
    assert.equal(p.volume, 100);
});

test('Lavalink filters: set one, ignore re-applying same one, clear', async () => {
    const p = fakePlayer();
    assert.equal((await actions.setFilter(p, t, 'nightcore')).ok, true);
    assert.equal(p.data.get('filter'), 'nightcore');
    assert.ok(p.filtersApplied.timescale);
    await actions.setFilter(p, t, 'nightcore');
    assert.deepEqual(p.calls, ['filters.set']);
    assert.equal((await actions.setFilter(p, t, 'evil')).ok, false);
    await actions.setFilter(p, t, 'none');
    assert.equal(p.data.get('filter'), null);
    await actions.setFilter(p, t, 'none');
    assert.deepEqual(p.calls, ['filters.set', 'filters.clear']);
});

test('seek validates time, converts seconds to ms, and rejects live streams', async () => {
    const p = fakePlayer();
    assert.equal((await actions.seek(p, t, null)).ok, false);
    assert.equal((await actions.seek(p, t, 10_000)).ok, false);
    const ok = await actions.seek(p, t, 30);
    assert.equal(ok.ok, true);
    assert.equal(ok.emoji, emojis.duration);
    assert.equal(p.calls.at(-1), 'seek:30000');
    p.queue.current = makeTrack(1, { isStream: true });
    assert.equal((await actions.seek(p, t, 30)).ok, false);
});

test('remove / move / jump / clear keep the current track in place', async () => {
    const p = fakePlayer(4);
    const current = p.queue.current;
    assert.equal(actions.remove(p, t, 0).ok, false);
    assert.equal(actions.remove(p, t, 5).ok, false);
    assert.equal(actions.remove(p, t, 2).ok, true);
    assert.equal(p.queue.length, 3);
    const moving = p.queue[2];
    assert.equal(actions.move(p, t, 3, 1).ok, true);
    assert.equal(p.queue[0], moving);
    assert.equal(actions.move(p, t, 0, 1).ok, false);
    assert.equal((await actions.jump(p, t, 9)).ok, false);
    assert.equal((await actions.jump(p, t, 2)).ok, true);
    assert.equal(p.queue.current, current);
    assert.equal(actions.clear(p, t).ok, true);
    assert.equal(p.queue.length, 0);
    assert.equal(actions.clear(p, t).ok, false);
});

test('shuffle needs at least two upcoming songs', async () => {
    assert.equal((await actions.shuffle(fakePlayer(1), t)).ok, false);
    assert.equal((await actions.shuffle(fakePlayer(2), t)).ok, true);
});

test('safely() turns destroyed player errors into friendly messages and rethrows others', async () => {
    const outcome = await actions.safely(async () => { throw new Error('Player is already destroyed'); }, t);
    assert.equal(outcome.ok, false);
    await assert.rejects(actions.safely(async () => { throw new Error('boom'); }, t), /boom/);
});
