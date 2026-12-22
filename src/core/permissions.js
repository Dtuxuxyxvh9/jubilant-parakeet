'use strict';

const config = require('../config');
const emojis = require('../emojis');
const { actorOf, say } = require('../handlers/guards');

function applicationOwnerIds(client) {
    const owner = client?.application?.owner;
    if (!owner) return [];
    if (owner.members?.size) return [...owner.members.keys()].map(String);
    return owner.id ? [String(owner.id)] : [];
}

function getOwnerIds(client) {
    const configured = Array.isArray(config.bot.ownerID) ? config.bot.ownerID.map(String) : [];
    const fallback = configured.length ? [] : applicationOwnerIds(client);
    return [...new Set([...configured, ...fallback])];
}

function isOwner(userOrId, client) {
    const id = typeof userOrId === 'string' ? userOrId : (userOrId?.id ? String(userOrId.id) : null);
    if (!id) return false;
    return getOwnerIds(client).includes(id);
}

function requireOwner(source, client, actionName = 'this command') {
    const actor = actorOf(source);
    if (isOwner(actor?.id, client)) return { ok: true, user: actor };
    return {
        ok: false,
        reply: () => say(source, `Only the **Bot Owner** can use ${actionName}.`, { emoji: emojis.cross }),
    };
}

function isBotMember(member) {
    return Boolean(member?.user?.bot || member?.bot);
}

module.exports = {
    getOwnerIds,
    isOwner,
    requireOwner,
    isBotMember,
};
