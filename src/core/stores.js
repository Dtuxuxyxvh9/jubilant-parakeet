'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const config = require('../config');
const { JsonStore } = require('./store');

let twoFourSevenStore = null;
let likedStore = null;
let prefixStore = null;
let noPrefixStore = null;
let premiumStore = null;
let afkStore = null;
let giveawayStore = null;
let relationshipStore = null;
let blacklistStore = null;
let commandRulesStore = null;

function twoFourSeven() {
    return (twoFourSevenStore ??= new JsonStore(path.join(config.dataDir, 'twofourseven')));
}

function liked() {
    return (likedStore ??= new JsonStore(path.join(config.dataDir, 'liked')));
}

function prefixes() {
    return (prefixStore ??= new JsonStore(path.join(config.dataDir, 'prefixes')));
}

function noprefix() {
    return (noPrefixStore ??= new JsonStore(path.join(config.dataDir, 'noprefix')));
}

function premium() {
    return (premiumStore ??= new JsonStore(path.join(config.dataDir, 'premium')));
}

function afk() {
    return (afkStore ??= new JsonStore(path.join(config.dataDir, 'afk')));
}

function giveaways() {
    return (giveawayStore ??= new JsonStore(path.join(config.dataDir, 'giveaways')));
}

function relationships() {
    return (relationshipStore ??= new JsonStore(path.join(config.dataDir, 'relationships')));
}

function blacklist() {
    return (blacklistStore ??= new JsonStore(path.join(config.dataDir, 'blacklist')));
}

function commandRules() {
    return (commandRulesStore ??= new JsonStore(path.join(config.dataDir, 'commandrules')));
}

// ─── Prefixes / Liked / 24-7 ───────────────────────────────────────────

function guildPrefix(guildId) {
    if (!guildId) return config.bot.prefix;
    return prefixes().get(guildId)?.prefix || config.bot.prefix;
}

async function setGuildPrefix(guildId, prefix) {
    return prefixes().set(guildId, { prefix });
}

function getLiked(userId) {
    const list = liked().get(userId);
    return Array.isArray(list) ? list : [];
}

async function setLiked(userId, songs) {
    return liked().set(userId, Array.isArray(songs) ? songs : []);
}

function get247(guildId) {
    return twoFourSeven().get(guildId) || null;
}

function getAll247() {
    const store = twoFourSeven();
    return store.keys().map((guildId) => store.get(guildId)).filter(Boolean);
}

async function set247(guildId, data) {
    return twoFourSeven().set(guildId, { guildId, ...data });
}

async function delete247(guildId) {
    return twoFourSeven().delete(guildId);
}

// ─── No-Prefix Access ──────────────────────────────────────────────────

function isExpired(expiresAt, now = Date.now()) {
    return expiresAt !== null && expiresAt !== undefined && Number(expiresAt) <= now;
}

function getNoPrefix(userId) {
    const entry = noprefix().get(userId);
    if (!entry) return null;
    if (isExpired(entry.expiresAt)) return null;
    return entry;
}

function hasNoPrefix(userId) {
    return Boolean(getNoPrefix(userId));
}

async function setNoPrefix(userId, { addedBy = null, durationMs = null, extend = true } = {}) {
    const existing = getNoPrefix(userId);
    const now = Date.now();
    let expiresAt = null;
    if (durationMs !== null && durationMs !== undefined) {
        const base = extend && existing?.expiresAt ? Math.max(now, Number(existing.expiresAt)) : now;
        if (extend && existing && existing.expiresAt === null) {
            expiresAt = null;
        } else {
            expiresAt = base + Number(durationMs);
        }
    }
    const record = {
        userId: String(userId),
        addedBy: addedBy || existing?.addedBy || null,
        grantedAt: existing?.grantedAt || now,
        updatedAt: now,
        expiresAt,
    };
    await noprefix().set(String(userId), record);
    return { record, extended: Boolean(existing) };
}

async function deleteNoPrefix(userId) {
    const had = Boolean(noprefix().get(String(userId)));
    await noprefix().delete(String(userId));
    return had;
}

async function clearNoPrefix() {
    const keys = noprefix().keys();
    await Promise.all(keys.map((key) => noprefix().delete(key)));
    return keys.length;
}

function getAllNoPrefix({ includeExpired = false } = {}) {
    const now = Date.now();
    return noprefix().keys()
        .map((key) => noprefix().get(key))
        .filter((entry) => entry && (includeExpired || !isExpired(entry.expiresAt, now)))
        .sort((a, b) => Number(a.grantedAt || 0) - Number(b.grantedAt || 0));
}

async function popExpiredNoPrefix(now = Date.now()) {
    const expired = [];
    for (const key of noprefix().keys()) {
        const entry = noprefix().get(key);
        if (entry && isExpired(entry.expiresAt, now)) {
            expired.push(entry);
            await noprefix().delete(key);
        }
    }
    return expired;
}

// ─── Premium (Guilds, Users, Redeem Codes) ─────────────────────────────

const gKey = (guildId) => `g_${guildId}`;
const uKey = (userId) => `u_${userId}`;
const cKey = (code) => `c_${String(code || '').trim().toUpperCase()}`;

function computeExpiry(existing, durationMs, extend) {
    const now = Date.now();
    if (durationMs === null || durationMs === undefined) return null;
    if (extend && existing && existing.expiresAt === null) return null;
    const base = extend && existing?.expiresAt ? Math.max(now, Number(existing.expiresAt)) : now;
    return base + Number(durationMs);
}

function getGuildPremium(guildId) {
    if (!guildId) return null;
    const entry = premium().get(gKey(guildId));
    if (!entry || isExpired(entry.expiresAt)) return null;
    return entry;
}

function isGuildPremium(guildId) {
    return Boolean(getGuildPremium(guildId));
}

async function setGuildPremium(guildId, { addedBy = null, durationMs = null, extend = true, claimedBy = null } = {}) {
    const existing = getGuildPremium(guildId);
    const now = Date.now();
    const record = {
        kind: 'guild',
        guildId: String(guildId),
        addedBy: addedBy || existing?.addedBy || null,
        claimedBy: claimedBy !== undefined ? claimedBy : (existing?.claimedBy ?? null),
        grantedAt: existing?.grantedAt || now,
        updatedAt: now,
        expiresAt: computeExpiry(existing, durationMs, extend),
    };
    await premium().set(gKey(guildId), record);
    return { record, extended: Boolean(existing) };
}

async function deleteGuildPremium(guildId) {
    const existing = premium().get(gKey(guildId));
    if (!existing) return false;
    if (existing.claimedBy) {
        const owner = getUserPremium(existing.claimedBy);
        if (owner && Array.isArray(owner.claimedGuilds)) {
            owner.claimedGuilds = owner.claimedGuilds.filter((id) => id !== String(guildId));
            await premium().set(uKey(owner.userId), owner);
        }
    }
    await premium().delete(gKey(guildId));
    return true;
}

function getAllGuildPremium() {
    const now = Date.now();
    return premium().keys()
        .filter((key) => key.startsWith('g_'))
        .map((key) => premium().get(key))
        .filter((entry) => entry && !isExpired(entry.expiresAt, now));
}

function getUserPremium(userId) {
    if (!userId) return null;
    const entry = premium().get(uKey(userId));
    if (!entry || isExpired(entry.expiresAt)) return null;
    return entry;
}

function isUserPremium(userId) {
    return Boolean(getUserPremium(userId));
}

async function setUserPremium(userId, { addedBy = null, durationMs = null, serverQuota = null, extend = true } = {}) {
    const existing = getUserPremium(userId);
    const now = Date.now();
    const quota = Math.max(1, Number(serverQuota ?? existing?.serverQuota ?? 1));
    const claimedGuilds = Array.isArray(existing?.claimedGuilds) ? existing.claimedGuilds : [];
    const expiresAt = computeExpiry(existing, durationMs, extend);
    const record = {
        kind: 'user',
        userId: String(userId),
        addedBy: addedBy || existing?.addedBy || null,
        serverQuota: quota,
        claimedGuilds,
        grantedAt: existing?.grantedAt || now,
        updatedAt: now,
        expiresAt,
    };
    await premium().set(uKey(userId), record);

    // Sync expiry onto servers already claimed by this user.
    for (const guildId of claimedGuilds) {
        const guildRec = premium().get(gKey(guildId));
        if (guildRec && guildRec.claimedBy === String(userId)) {
            await premium().set(gKey(guildId), { ...guildRec, expiresAt, updatedAt: now });
        }
    }

    return { record, extended: Boolean(existing) };
}

async function deleteUserPremium(userId) {
    const existing = premium().get(uKey(userId));
    if (!existing) return false;
    for (const guildId of existing.claimedGuilds || []) {
        const guildRec = premium().get(gKey(guildId));
        if (guildRec && guildRec.claimedBy === String(userId)) {
            await premium().delete(gKey(guildId));
        }
    }
    await premium().delete(uKey(userId));
    return true;
}

function getAllUserPremium() {
    const now = Date.now();
    return premium().keys()
        .filter((key) => key.startsWith('u_'))
        .map((key) => premium().get(key))
        .filter((entry) => entry && !isExpired(entry.expiresAt, now));
}

async function claimGuildPremium(userId, guildId) {
    const userPrem = getUserPremium(userId);
    if (!userPrem) return { ok: false, reason: 'no_user_premium' };

    const gid = String(guildId);
    const claimed = Array.isArray(userPrem.claimedGuilds) ? [...userPrem.claimedGuilds] : [];
    if (claimed.includes(gid)) return { ok: false, reason: 'already_claimed' };

    const quota = Math.max(1, Number(userPrem.serverQuota || 1));
    if (claimed.length >= quota) {
        return { ok: false, reason: 'quota_full', quota, claimed };
    }

    const existingGuild = getGuildPremium(gid);
    if (existingGuild && existingGuild.claimedBy && existingGuild.claimedBy !== String(userId)) {
        return { ok: false, reason: 'guild_already_claimed' };
    }

    claimed.push(gid);
    await premium().set(uKey(userId), { ...userPrem, claimedGuilds: claimed, updatedAt: Date.now() });
    const guildRecord = {
        kind: 'guild',
        guildId: gid,
        addedBy: userPrem.addedBy || String(userId),
        claimedBy: String(userId),
        grantedAt: Date.now(),
        updatedAt: Date.now(),
        expiresAt: userPrem.expiresAt ?? null,
    };
    await premium().set(gKey(gid), guildRecord);
    return { ok: true, user: { ...userPrem, claimedGuilds: claimed }, guild: guildRecord };
}

async function unclaimGuildPremium(userId, guildId) {
    const userPrem = getUserPremium(userId);
    if (!userPrem) return { ok: false, reason: 'no_user_premium' };
    const gid = String(guildId);
    const claimed = Array.isArray(userPrem.claimedGuilds) ? userPrem.claimedGuilds : [];
    if (!claimed.includes(gid)) return { ok: false, reason: 'not_claimed_by_user' };

    const updatedClaimed = claimed.filter((id) => id !== gid);
    await premium().set(uKey(userId), { ...userPrem, claimedGuilds: updatedClaimed, updatedAt: Date.now() });
    const guildRec = premium().get(gKey(gid));
    if (guildRec && guildRec.claimedBy === String(userId)) {
        await premium().delete(gKey(gid));
    }
    return { ok: true, claimed: updatedClaimed };
}

function generateCodeString() {
    const part = () => crypto.randomBytes(2).toString('hex').toUpperCase();
    return `AUR-${part()}-${part()}-${part()}`;
}

async function createPremiumCode({ target = 'user', durationMs = null, serverQuota = 1, createdBy = null, code = null } = {}) {
    const clean = String(code || generateCodeString()).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!clean) throw new Error('Invalid code');
    const record = {
        kind: 'code',
        code: clean,
        target: target === 'guild' ? 'guild' : 'user',
        durationMs: durationMs === null ? null : Number(durationMs),
        serverQuota: Math.max(1, Number(serverQuota || 1)),
        createdBy,
        createdAt: Date.now(),
        usedBy: null,
        usedAt: null,
        usedTargetId: null,
    };
    await premium().set(cKey(clean), record);
    return record;
}

function getPremiumCode(code) {
    const clean = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,40}$/.test(clean)) return null;
    return premium().get(cKey(clean));
}

function getAllPremiumCodes({ unusedOnly = false } = {}) {
    return premium().keys()
        .filter((key) => key.startsWith('c_'))
        .map((key) => premium().get(key))
        .filter((entry) => entry && (!unusedOnly || !entry.usedBy));
}

async function deletePremiumCode(code) {
    const clean = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,40}$/.test(clean)) return false;
    const had = Boolean(premium().get(cKey(clean)));
    await premium().delete(cKey(clean));
    return had;
}

async function redeemPremiumCode(code, { userId, guildId = null } = {}) {
    const entry = getPremiumCode(code);
    if (!entry) return { ok: false, reason: 'not_found' };
    if (entry.usedBy) return { ok: false, reason: 'already_used' };
    if (entry.target === 'guild' && !guildId) return { ok: false, reason: 'guild_required' };

    const now = Date.now();
    await premium().set(cKey(entry.code), {
        ...entry,
        usedBy: String(userId),
        usedAt: now,
        usedTargetId: entry.target === 'guild' ? String(guildId) : String(userId),
    });

    if (entry.target === 'guild') {
        const res = await setGuildPremium(guildId, {
            addedBy: entry.createdBy || String(userId),
            durationMs: entry.durationMs,
            extend: true,
        });
        return { ok: true, target: 'guild', record: res.record, code: entry };
    }

    const res = await setUserPremium(userId, {
        addedBy: entry.createdBy || String(userId),
        durationMs: entry.durationMs,
        serverQuota: entry.serverQuota,
        extend: true,
    });
    return { ok: true, target: 'user', record: res.record, code: entry };
}

async function popExpiredPremium(now = Date.now()) {
    const expiredGuilds = [];
    const expiredUsers = [];
    for (const key of premium().keys()) {
        const entry = premium().get(key);
        if (!entry || !isExpired(entry.expiresAt, now)) continue;
        if (entry.kind === 'user') {
            expiredUsers.push(entry);
            await deleteUserPremium(entry.userId);
        } else if (entry.kind === 'guild') {
            expiredGuilds.push(entry);
            await deleteGuildPremium(entry.guildId);
        }
    }
    return { expiredGuilds, expiredUsers };
}

// ─── AFK ───────────────────────────────────────────────────────────────

const afkScopeKey = (scopeId) => `s_${scopeId}`;

function readAfkScope(scopeId) {
    const raw = afk().get(afkScopeKey(scopeId));
    return raw && typeof raw === 'object' ? raw : {};
}

function getAfk(guildId, userId) {
    const uid = String(userId);
    if (guildId) {
        const local = readAfkScope(guildId)[uid];
        if (local) return local;
    }
    return readAfkScope('GLOBAL')[uid] || null;
}

async function setAfk(scopeId, userId, reason = 'AFK') {
    const scope = String(scopeId);
    const uid = String(userId);
    const map = { ...readAfkScope(scope) };
    const record = {
        userId: uid,
        scopeId: scope,
        reason: String(reason || 'AFK').slice(0, 400),
        since: Date.now(),
        missed: [],
    };
    map[uid] = record;
    await afk().set(afkScopeKey(scope), map);
    return record;
}

async function deleteAfk(scopeId, userId) {
    const scope = String(scopeId);
    const uid = String(userId);
    const map = { ...readAfkScope(scope) };
    const removed = map[uid] || null;
    if (!removed) return null;
    delete map[uid];
    if (Object.keys(map).length === 0) await afk().delete(afkScopeKey(scope));
    else await afk().set(afkScopeKey(scope), map);
    return removed;
}

function getGuildAfks(guildId) {
    const local = guildId ? Object.values(readAfkScope(guildId)) : [];
    const global = Object.values(readAfkScope('GLOBAL'));
    const byUser = new Map();
    for (const item of global) byUser.set(item.userId, item);
    for (const item of local) byUser.set(item.userId, item);
    return [...byUser.values()].sort((a, b) => Number(b.since || 0) - Number(a.since || 0));
}

async function addMissedPing(scopeId, targetUserId, { mentionerId, guildId, channelId, url }) {
    const scope = String(scopeId);
    const uid = String(targetUserId);
    const map = { ...readAfkScope(scope) };
    const entry = map[uid];
    if (!entry) return;
    const missed = Array.isArray(entry.missed) ? [...entry.missed] : [];
    const idx = missed.findIndex((m) => m.mentionerId === String(mentionerId));
    if (idx >= 0) {
        missed[idx] = {
            ...missed[idx],
            count: (missed[idx].count || 1) + 1,
            channelId: String(channelId),
            url: url || missed[idx].url,
            lastAt: Date.now(),
        };
    } else if (missed.length < 50) {
        missed.push({
            mentionerId: String(mentionerId),
            guildId: String(guildId),
            channelId: String(channelId),
            url: url || null,
            count: 1,
            lastAt: Date.now(),
        });
    }
    map[uid] = { ...entry, missed };
    await afk().set(afkScopeKey(scope), map);
}

// ─── Giveaways ─────────────────────────────────────────────────────────

function getGiveaway(messageId) {
    if (!messageId || !/^\d{10,30}$/.test(String(messageId))) return null;
    return giveaways().get(String(messageId));
}

async function setGiveaway(data) {
    await giveaways().set(String(data.messageId), data);
    return data;
}

async function deleteGiveaway(messageId) {
    const had = Boolean(getGiveaway(messageId));
    await giveaways().delete(String(messageId));
    return had;
}

function getAllGiveaways() {
    return giveaways().keys()
        .map((id) => giveaways().get(id))
        .filter(Boolean);
}

function getGuildGiveaways(guildId) {
    return getAllGiveaways()
        .filter((g) => g.guildId === String(guildId))
        .sort((a, b) => Number(a.endTime || 0) - Number(b.endTime || 0));
}

// ─── Relationships (Marry / Adopt) ─────────────────────────────────────

function emptyRelation(userId) {
    return { userId: String(userId), spouseId: null, marriedAt: null, parents: [], children: [] };
}

function getRelationship(userId) {
    const data = relationships().get(uKey(userId));
    return data ? { ...emptyRelation(userId), ...data } : emptyRelation(userId);
}

async function marryUsers(user1Id, user2Id) {
    const u1 = String(user1Id);
    const u2 = String(user2Id);
    const now = Date.now();
    const r1 = getRelationship(u1);
    const r2 = getRelationship(u2);
    await relationships().set(uKey(u1), { ...r1, spouseId: u2, marriedAt: now });
    await relationships().set(uKey(u2), { ...r2, spouseId: u1, marriedAt: now });
    return now;
}

async function divorceUsers(userId) {
    const uid = String(userId);
    const rel = getRelationship(uid);
    const partnerId = rel.spouseId;
    await relationships().set(uKey(uid), { ...rel, spouseId: null, marriedAt: null });
    if (partnerId) {
        const partner = getRelationship(partnerId);
        if (partner.spouseId === uid) {
            await relationships().set(uKey(partnerId), { ...partner, spouseId: null, marriedAt: null });
        }
    }
    return partnerId;
}

async function adoptUser(parentId, childId) {
    const pid = String(parentId);
    const cid = String(childId);
    const parent = getRelationship(pid);
    const child = getRelationship(cid);
    const children = parent.children.includes(cid) ? parent.children : [...parent.children, cid];
    const parents = child.parents.includes(pid) ? child.parents : [...child.parents, pid];
    await relationships().set(uKey(pid), { ...parent, children });
    await relationships().set(uKey(cid), { ...child, parents });
    return { parent: { ...parent, children }, child: { ...child, parents } };
}

async function disownUser(parentId, childId) {
    const pid = String(parentId);
    const cid = String(childId);
    const parent = getRelationship(pid);
    const child = getRelationship(cid);
    await relationships().set(uKey(pid), { ...parent, children: parent.children.filter((id) => id !== cid) });
    await relationships().set(uKey(cid), { ...child, parents: child.parents.filter((id) => id !== pid) });
}

// ─── Blacklist ─────────────────────────────────────────────────────────

function getBlacklist(userId) {
    return blacklist().get(uKey(userId));
}

function isBlacklisted(userId) {
    return Boolean(getBlacklist(userId));
}

async function addBlacklist(userId, { reason = 'No reason provided', addedBy = null } = {}) {
    const record = { userId: String(userId), reason: String(reason).slice(0, 300), addedBy, addedAt: Date.now() };
    await blacklist().set(uKey(userId), record);
    return record;
}

async function removeBlacklist(userId) {
    const had = isBlacklisted(userId);
    await blacklist().delete(uKey(userId));
    return had;
}

function getAllBlacklist() {
    return blacklist().keys()
        .map((key) => blacklist().get(key))
        .filter(Boolean);
}

// ─── Command Channel Restrictions & Disables ───────────────────────────

const PROTECTED_COMMANDS = new Set(['restrict', 'disable']);

function emptyRules() {
    return { restricted: {}, disabled: {} };
}

function getCommandRules(guildId) {
    if (!guildId) return emptyRules();
    const raw = commandRules().get(String(guildId));
    return {
        restricted: raw?.restricted && typeof raw.restricted === 'object' ? raw.restricted : {},
        disabled: raw?.disabled && typeof raw.disabled === 'object' ? raw.disabled : {},
    };
}

async function saveCommandRules(guildId, rules) {
    const hasRestricted = Object.keys(rules.restricted).length > 0;
    const hasDisabled = Object.keys(rules.disabled).length > 0;
    if (!hasRestricted && !hasDisabled) {
        await commandRules().delete(String(guildId));
        return emptyRules();
    }
    await commandRules().set(String(guildId), rules);
    return rules;
}

async function restrictCommandChannel(guildId, commandName, channelId) {
    const name = String(commandName).toLowerCase();
    const cid = String(channelId);
    const rules = getCommandRules(guildId);
    const list = Array.isArray(rules.restricted[name]) ? [...rules.restricted[name]] : [];
    const added = !list.includes(cid);
    if (added) list.push(cid);
    rules.restricted = { ...rules.restricted, [name]: list };
    await saveCommandRules(guildId, rules);
    return { added, channels: list };
}

async function unrestrictCommandChannel(guildId, commandName, channelId = null) {
    const name = String(commandName).toLowerCase();
    const rules = getCommandRules(guildId);
    const list = rules.restricted[name];
    if (!Array.isArray(list) || !list.length) return { removed: false, channels: [] };

    if (!channelId) {
        const nextRestricted = { ...rules.restricted };
        delete nextRestricted[name];
        await saveCommandRules(guildId, { ...rules, restricted: nextRestricted });
        return { removed: true, channels: [] };
    }

    const cid = String(channelId);
    if (!list.includes(cid)) return { removed: false, channels: list };
    const filtered = list.filter((id) => id !== cid);
    const nextRestricted = { ...rules.restricted };
    if (filtered.length) nextRestricted[name] = filtered;
    else delete nextRestricted[name];
    await saveCommandRules(guildId, { ...rules, restricted: nextRestricted });
    return { removed: true, channels: filtered };
}

async function clearRestrictedCommands(guildId) {
    const rules = getCommandRules(guildId);
    const count = Object.keys(rules.restricted).length;
    await saveCommandRules(guildId, { ...rules, restricted: {} });
    return count;
}

async function disableCommand(guildId, commandName, scope = '*') {
    const name = String(commandName).toLowerCase();
    const target = String(scope);
    const rules = getCommandRules(guildId);
    const current = Array.isArray(rules.disabled[name]) ? [...rules.disabled[name]] : [];
    if (target === '*') {
        const changed = !(current.length === 1 && current[0] === '*');
        rules.disabled = { ...rules.disabled, [name]: ['*'] };
        await saveCommandRules(guildId, rules);
        return { changed, scopes: ['*'] };
    }
    if (current.includes('*')) {
        return { changed: false, scopes: ['*'] };
    }
    const changed = !current.includes(target);
    if (changed) current.push(target);
    rules.disabled = { ...rules.disabled, [name]: current };
    await saveCommandRules(guildId, rules);
    return { changed, scopes: current };
}

async function enableCommand(guildId, commandName, scope = null) {
    const name = String(commandName).toLowerCase();
    const rules = getCommandRules(guildId);
    const current = rules.disabled[name];
    if (!Array.isArray(current) || !current.length) return { changed: false, scopes: [] };

    if (!scope || scope === '*') {
        const nextDisabled = { ...rules.disabled };
        delete nextDisabled[name];
        await saveCommandRules(guildId, { ...rules, disabled: nextDisabled });
        return { changed: true, scopes: [] };
    }

    const target = String(scope);
    if (!current.includes(target)) return { changed: false, scopes: current };
    const filtered = current.filter((id) => id !== target);
    const nextDisabled = { ...rules.disabled };
    if (filtered.length) nextDisabled[name] = filtered;
    else delete nextDisabled[name];
    await saveCommandRules(guildId, { ...rules, disabled: nextDisabled });
    return { changed: true, scopes: filtered };
}

async function clearDisabledCommands(guildId) {
    const rules = getCommandRules(guildId);
    const count = Object.keys(rules.disabled).length;
    await saveCommandRules(guildId, { ...rules, disabled: {} });
    return count;
}

function checkCommandAccess(guildId, channelId, commandName) {
    const name = String(commandName || '').toLowerCase();
    if (!guildId || !name || PROTECTED_COMMANDS.has(name)) return { allowed: true };

    const rules = getCommandRules(guildId);
    const disabledScopes = rules.disabled[name];
    if (Array.isArray(disabledScopes) && disabledScopes.length) {
        if (disabledScopes.includes('*')) return { allowed: false, reason: 'disabled_server', commandName: name };
        if (channelId && disabledScopes.includes(String(channelId))) {
            return { allowed: false, reason: 'disabled_channel', commandName: name, channelId: String(channelId) };
        }
    }

    const allowedChannels = rules.restricted[name];
    if (Array.isArray(allowedChannels) && allowedChannels.length && !allowedChannels.includes(String(channelId))) {
        return { allowed: false, reason: 'restricted_channel', commandName: name, allowedChannels };
    }

    return { allowed: true };
}

function resetStores() {
    twoFourSevenStore = null;
    likedStore = null;
    prefixStore = null;
    noPrefixStore = null;
    premiumStore = null;
    afkStore = null;
    giveawayStore = null;
    relationshipStore = null;
    blacklistStore = null;
    commandRulesStore = null;
}

module.exports = {
    guildPrefix,
    setGuildPrefix,
    getLiked,
    setLiked,
    get247,
    getAll247,
    set247,
    delete247,
    // No-prefix
    getNoPrefix,
    hasNoPrefix,
    setNoPrefix,
    deleteNoPrefix,
    clearNoPrefix,
    getAllNoPrefix,
    popExpiredNoPrefix,
    // Premium
    getGuildPremium,
    isGuildPremium,
    setGuildPremium,
    deleteGuildPremium,
    getAllGuildPremium,
    getUserPremium,
    isUserPremium,
    setUserPremium,
    deleteUserPremium,
    getAllUserPremium,
    claimGuildPremium,
    unclaimGuildPremium,
    createPremiumCode,
    getPremiumCode,
    getAllPremiumCodes,
    deletePremiumCode,
    redeemPremiumCode,
    popExpiredPremium,
    // AFK
    getAfk,
    setAfk,
    deleteAfk,
    getGuildAfks,
    addMissedPing,
    // Giveaways
    getGiveaway,
    setGiveaway,
    deleteGiveaway,
    getAllGiveaways,
    getGuildGiveaways,
    // Relationships
    getRelationship,
    marryUsers,
    divorceUsers,
    adoptUser,
    disownUser,
    // Blacklist
    getBlacklist,
    isBlacklisted,
    addBlacklist,
    removeBlacklist,
    getAllBlacklist,
    // Command rules
    PROTECTED_COMMANDS,
    getCommandRules,
    restrictCommandChannel,
    unrestrictCommandChannel,
    clearRestrictedCommands,
    disableCommand,
    enableCommand,
    clearDisabledCommands,
    checkCommandAccess,
    resetStores,
};
