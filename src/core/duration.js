'use strict';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

const PERMANENT_ALIASES = new Set(['p', 'perm', 'permanent', 'lifetime', 'forever', 'inf', 'infinite']);

/**
 * Parse human durations like 30s, 10m, 24h, 7d, 2w, 1mo, 1y, or permanent.
 * Set defaultUnitMonths=true when bare `m` means 30d (access/premium durations);
 * keep false when `m` means minutes (giveaways).
 */
function parseDuration(input, { allowPermanent = false, defaultUnitMonths = false, maxMs = 10 * YEAR } = {}) {
    if (input === undefined || input === null || String(input).trim() === '') {
        return allowPermanent ? { ok: true, permanent: true, ms: null } : { ok: false, permanent: false, ms: null };
    }

    const raw = String(input).trim().toLowerCase();
    if (PERMANENT_ALIASES.has(raw)) {
        if (!allowPermanent) return { ok: false, permanent: false, ms: null };
        return { ok: true, permanent: true, ms: null };
    }

    const match = raw.match(/^(\d+)(s|sec|secs|second|seconds|m|min|mins|minute|minutes|mo|mon|mos|month|months|h|hr|hrs|hour|hours|d|day|days|w|wk|wks|week|weeks|y|yr|yrs|year|years)$/);
    if (!match) return { ok: false, permanent: false, ms: null };

    const amount = Number.parseInt(match[1], 10);
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false, permanent: false, ms: null };

    const unit = match[2];
    let mult;
    if (['s', 'sec', 'secs', 'second', 'seconds'].includes(unit)) mult = SECOND;
    else if (['min', 'mins', 'minute', 'minutes'].includes(unit)) mult = MINUTE;
    else if (['mo', 'mon', 'mos', 'month', 'months'].includes(unit)) mult = MONTH;
    else if (unit === 'm') mult = defaultUnitMonths ? MONTH : MINUTE;
    else if (['h', 'hr', 'hrs', 'hour', 'hours'].includes(unit)) mult = HOUR;
    else if (['d', 'day', 'days'].includes(unit)) mult = DAY;
    else if (['w', 'wk', 'wks', 'week', 'weeks'].includes(unit)) mult = WEEK;
    else mult = YEAR;

    const ms = Math.min(maxMs, amount * mult);
    return { ok: true, permanent: false, ms };
}

function formatRelativeDuration(ms) {
    const totalSeconds = Math.max(0, Math.floor(Number(ms || 0) / 1000));
    if (totalSeconds < 60) return `${totalSeconds}s`;
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hours) parts.push(`${hours}h`);
    if (minutes) parts.push(`${minutes}m`);
    if (!days && !hours && seconds) parts.push(`${seconds}s`);
    return parts.join(' ');
}

function formatTimestamp(ms, style = 'R') {
    const unix = Math.floor(Number(ms) / 1000);
    return `<t:${unix}:${style}>`;
}

function formatExpiry(expiresAt) {
    if (!expiresAt) return 'Permanent';
    return `${formatTimestamp(expiresAt, 'R')} (${formatTimestamp(expiresAt, 'f')})`;
}

module.exports = {
    SECOND,
    MINUTE,
    HOUR,
    DAY,
    WEEK,
    MONTH,
    YEAR,
    parseDuration,
    formatRelativeDuration,
    formatTimestamp,
    formatExpiry,
};
