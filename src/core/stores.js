'use strict';

const path = require('node:path');
const config = require('../config');
const { JsonStore } = require('./store');

let twoFourSevenStore = null;
let likedStore = null;
let prefixStore = null;

function twoFourSeven() {
    return (twoFourSevenStore ??= new JsonStore(path.join(config.dataDir, 'twofourseven')));
}

function liked() {
    return (likedStore ??= new JsonStore(path.join(config.dataDir, 'liked')));
}

function prefixes() {
    return (prefixStore ??= new JsonStore(path.join(config.dataDir, 'prefixes')));
}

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

function resetStores() {
    twoFourSevenStore = null;
    likedStore = null;
    prefixStore = null;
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
    resetStores,
};
