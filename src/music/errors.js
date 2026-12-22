'use strict';

/**
 * Map a Lavalink / Kazagumo / Discord error to a translation key.
 */
const RULES = [
    [(code) => code === 'VOICE_FULL', 'ui.voice_full'],
    [(code) => code === 'VOICE_MISSING_PERMS', 'errors.voice_no_permission'],
    [(code) => code === 'VOICE_CONNECT_FAILED' || code === 'VOICE_RECONNECT_FAILED', 'musicplayer.failed_connect_voice'],
    [(code) => code === 'NO_RESULT', 'musicplayer.no_results_found'],
    [(code) => code === 'NO_NODES' || code === 'LAVALINK_UNAVAILABLE', 'errors.network_error'],
    [(code, text) => /429|too many requests|rate.?limit/.test(text), 'errors.rate_limited'],
    [(code, text) => /econnreset|etimedout|enotfound|eai_again|socket hang up|network|timed out|fetch failed/.test(text), 'errors.network_error'],
    [(code, text) => /no nodes are online|no lavalink|lavalink.*unavailable/.test(text), 'errors.network_error'],
    [(code, text) => /missing permission|permission.*(connect|speak)|not allowed to speak/.test(text), 'errors.voice_no_permission'],
    [(code, text) => /age.?restrict/.test(text), 'errors.youtube_age_restricted'],
    [(code, text) => /unavailable|private video|removed|not available/.test(text), 'errors.youtube_unavailable'],
    [(code, text) => /geo.?restrict|country/.test(text), 'errors.youtube_geo_blocked'],
    [(code, text) => /loadfailed|stream|playback|track/.test(text), 'errors.stream_failed'],
];

function errorKey(error) {
    const code = error?.errorCode || error?.code || '';
    const text = `${error?.message || ''}`.toLowerCase();
    for (const [test, key] of RULES) {
        if (test(String(code), text)) return key;
    }
    return 'errors.unknown';
}

module.exports = { errorKey };
