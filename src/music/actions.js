'use strict';

const config = require('../config');
const emojis = require('../emojis');
const { formatDuration } = require('../core/format');
const views = require('../ui/views');

const result = (ok, message, emoji = ok ? emojis.check : emojis.warn) => ({ ok, message, emoji });

const LOOP_MODES = ['none', 'track', 'queue'];
const LOOP_MESSAGES = {
    none: 'buttonhandler.loop_mode_off',
    track: 'buttonhandler.loop_mode_track',
    queue: 'buttonhandler.loop_mode_queue',
};

const LAVALINK_FILTERS = {
    bassboost: { equalizer: [{ band: 0, gain: 0.3 }, { band: 1, gain: 0.25 }, { band: 2, gain: 0.2 }, { band: 3, gain: 0.1 }] },
    nightcore: { timescale: { speed: 1.15, pitch: 1.2, rate: 1.0 } },
    vaporwave: { timescale: { speed: 0.85, pitch: 0.85, rate: 1.0 }, tremolo: { depth: 0.3, frequency: 10 } },
    '3d': { rotation: { rotationHz: 0.2 } },
    karaoke: { karaoke: { level: 1.0, monoLevel: 1.0, filterBand: 220.0, filterWidth: 100.0 } },
    echo: { vibrato: { frequency: 4.0, depth: 0.75 } },
    surround: { equalizer: [{ band: 0, gain: 0.2 }, { band: 10, gain: 0.25 }, { band: 12, gain: 0.3 }], rotation: { rotationHz: 0.1 } },
    tremolo: { tremolo: { depth: 0.5, frequency: 5.0 } },
};

async function togglePause(player, t) {
    if (player.paused) {
        player.pause(false);
        return result(true, t('buttonhandler.music_resumed'), emojis.play);
    }
    player.pause(true);
    return result(true, t('buttonhandler.music_paused'), emojis.pause);
}

async function pause(player, t) {
    if (player.paused) return result(false, t('ui.already_paused'), emojis.info);
    player.pause(true);
    return result(true, t('buttonhandler.music_paused'), emojis.pause);
}

async function resume(player, t) {
    if (!player.paused) return result(false, t('ui.not_paused'), emojis.info);
    player.pause(false);
    return result(true, t('buttonhandler.music_resumed'), emojis.play);
}

async function skip(player, t) {
    if (!player.queue.length && !player.data.get('autoplay')) {
        return result(false, t('buttonhandler.no_songs_to_skip'), emojis.info);
    }
    const current = player.queue.current;
    player.skip();
    return result(true, `${t('buttonhandler.song_skipped_title')}: **${current?.title ?? ''}**`, emojis.skip);
}

async function previous(player, t) {
    const prev = player.getPrevious?.(true) ?? player.queue.previous?.shift();
    if (!prev) return result(false, t('buttonhandler.no_previous_song'), emojis.info);
    await player.play(prev, { replaceCurrent: false });
    return result(true, t('buttonhandler.moved_to_previous'), emojis.previous);
}

async function stop(player, t, manager) {
    await manager.endPanel(player.guildId, { titleKey: 'buttonhandler.music_stopped_title' });
    player.data.set('autoplay', false);
    player.setLoop('none');
    player.queue.clear();
    await manager.destroyPlayer(player);
    return result(true, t('buttonhandler.music_stopped_title'), emojis.stop);
}

async function shuffle(player, t) {
    if (player.queue.length < 2) return result(false, t('buttonhandler.minimum_songs_shuffle'), emojis.info);
    player.queue.shuffle();
    return result(true, t('buttonhandler.songs_shuffled', { count: player.queue.length }), emojis.shuffle);
}

function normalizeLoopMode(mode) {
    if (typeof mode === 'number') return LOOP_MODES[mode] || 'none';
    if (LOOP_MODES.includes(mode)) return mode;
    return null;
}

function setLoop(player, t, mode) {
    const currentIndex = Math.max(0, LOOP_MODES.indexOf(player.loop || 'none'));
    const next = mode === undefined ? LOOP_MODES[(currentIndex + 1) % 3] : normalizeLoopMode(mode);
    if (!next) return result(false, t('errors.unknown'), emojis.warn);
    player.setLoop(next);
    return result(true, t(LOOP_MESSAGES[next]), emojis.loop);
}

function toggleAutoplay(player, t) {
    const enabled = !Boolean(player.data.get('autoplay'));
    player.data.set('autoplay', enabled);
    return result(true, enabled ? t('buttons.autoplay_on') : t('buttons.autoplay_off'), emojis.playing || emojis.streaming);
}

async function setVolume(player, t, value) {
    const volume = Number(value);
    if (!Number.isInteger(volume) || volume < 0 || volume > config.bot.maxVolume) {
        return result(false, t('modalhandler.invalid_volume'), emojis.warn);
    }
    await player.setVolume(volume);
    return result(true, t('modalhandler.volume_changed_desc', { volume }), volume === 0 ? emojis.voldown : emojis.volup);
}

async function setFilter(player, t, name) {
    if (!name || name === 'none' || name === 'clear') {
        if (player.data.get('filter')) {
            await player.shoukaku.clearFilters();
            player.data.set('filter', null);
        }
        return result(true, t('ui.filter', { filter: t('ui.filter_none') }), emojis.settings || emojis.check);
    }
    const payload = LAVALINK_FILTERS[name];
    if (!payload) return result(false, t('errors.unknown'), emojis.cross);
    if (player.data.get('filter') !== name) {
        await player.shoukaku.setFilters(payload);
        player.data.set('filter', name);
    }
    return result(true, t('ui.filter', { filter: views.FILTER_LABELS[name] }), emojis.settings || emojis.check);
}

async function seek(player, t, seconds) {
    const song = player.queue.current;
    const durationSec = Math.floor((song?.length || 0) / 1000);
    if (!song || song.isStream || !durationSec) return result(false, t('ui.seek_live'), emojis.warn);
    if (seconds === null || seconds < 0 || seconds >= durationSec) return result(false, t('ui.seek_invalid'), emojis.warn);
    await player.seek(seconds * 1000);
    return result(true, t('ui.seeked', { time: formatDuration(seconds) }), emojis.duration);
}

function remove(player, t, position) {
    if (!Number.isInteger(position) || position < 1 || position > player.queue.length) {
        return result(false, t('ui.invalid_position', { position }), emojis.warn);
    }
    const [song] = player.queue.splice(position - 1, 1);
    return result(true, t('ui.removed', { title: song.title }), emojis.check);
}

function move(player, t, from, to) {
    const last = player.queue.length;
    if (!Number.isInteger(from) || from < 1 || from > last) return result(false, t('ui.invalid_position', { position: from }), emojis.warn);
    if (!Number.isInteger(to) || to < 1 || to > last) return result(false, t('ui.invalid_position', { position: to }), emojis.warn);
    const [song] = player.queue.splice(from - 1, 1);
    player.queue.splice(to - 1, 0, song);
    return result(true, t('ui.moved', { title: song.title, position: to }), emojis.check);
}

async function jump(player, t, position) {
    if (!Number.isInteger(position) || position < 1 || position > player.queue.length) {
        return result(false, t('ui.invalid_position', { position }), emojis.warn);
    }
    const song = player.queue[position - 1];
    player.queue.splice(0, position - 1);
    player.skip();
    return result(true, t('ui.jumped', { title: song.title }), emojis.skip);
}

function clear(player, t) {
    const count = player.queue.length;
    if (count < 1) return result(false, t('buttonhandler.no_songs_in_queue'), emojis.info);
    player.queue.clear();
    return result(true, t('buttonhandler.songs_cleared', { count }), emojis.del || emojis.check);
}

async function safely(action, t) {
    try {
        return await action();
    } catch (error) {
        if (error?.message?.includes('already destroyed')) {
            return result(false, t('commands.nowplaying.no_track'), emojis.info);
        }
        throw error;
    }
}

module.exports = {
    LAVALINK_FILTERS,
    togglePause,
    pause,
    resume,
    skip,
    previous,
    stop,
    shuffle,
    setLoop,
    toggleAutoplay,
    setVolume,
    setFilter,
    seek,
    remove,
    move,
    jump,
    clear,
    safely,
};
