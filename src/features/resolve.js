'use strict';

const { isInteraction, actorOf } = require('../handlers/guards');

function extractId(raw) {
    const match = String(raw || '').trim().match(/^(?:<[@#][!&]?(\d{17,20})>|(\d{17,20}))$/);
    return match ? (match[1] || match[2]) : null;
}

async function resolveUser(source, args = [], optionName = 'user', { allowSelf = false, allowReply = true } = {}) {
    if (isInteraction(source)) {
        const picked = source.options?.getUser?.(optionName);
        if (picked) return picked;
        return allowSelf ? actorOf(source) : null;
    }

    const client = source.client;
    const raw = Array.isArray(args) ? args.join(' ').trim() : String(args || '').trim();
    const first = Array.isArray(args) ? args[0] : raw.split(/\s+/)[0];
    const id = extractId(first);

    if (id) {
        const mentioned = source.mentions?.users?.get(id);
        if (mentioned) return mentioned;
        const fetched = await client.users.fetch(id).catch(() => null);
        if (fetched) return fetched;
    }

    if (raw && source.guild) {
        const query = raw.toLowerCase();
        const cached = source.guild.members.cache.find((m) =>
            m.user.username.toLowerCase() === query
            || m.displayName.toLowerCase() === query
            || m.user.username.toLowerCase().startsWith(query)
            || m.displayName.toLowerCase().startsWith(query));
        if (cached) return cached.user;

        const searched = await source.guild.members.fetch({ query: first, limit: 1 }).catch(() => null);
        const found = searched?.first?.();
        if (found) return found.user;
    }

    if (allowReply && source.reference?.messageId && source.channel?.messages?.fetch) {
        const ref = await source.channel.messages.fetch(source.reference.messageId).catch(() => null);
        if (ref?.author) return ref.author;
    }

    return allowSelf ? actorOf(source) : null;
}

async function resolveMember(source, args = [], optionName = 'user', { allowSelf = true, allowReply = true } = {}) {
    if (isInteraction(source)) {
        const optMember = source.options?.getMember?.(optionName);
        if (optMember) return optMember;
        const optUser = source.options?.getUser?.(optionName);
        if (optUser && source.guild) return source.guild.members.fetch(optUser.id).catch(() => null);
        return allowSelf ? source.member : null;
    }

    const user = await resolveUser(source, args, optionName, { allowSelf: false, allowReply });
    if (!user) return allowSelf ? source.member : null;
    return source.guild?.members?.fetch?.(user.id).catch(() => null) || null;
}

function resolveChannel(source, args = [], optionName = 'channel', { fallbackCurrent = true } = {}) {
    if (isInteraction(source)) {
        return source.options?.getChannel?.(optionName) || (fallbackCurrent ? source.channel : null);
    }

    const raw = Array.isArray(args) ? args.join(' ').trim() : String(args || '').trim();
    const first = Array.isArray(args) ? args[0] : raw.split(/\s+/)[0];
    const id = extractId(first);
    if (id && source.guild) {
        const found = source.guild.channels.cache.get(id);
        if (found) return found;
    }
    if (raw && source.guild) {
        const q = raw.toLowerCase();
        const byName = source.guild.channels.cache.find((c) => c.name?.toLowerCase() === q)
            || source.guild.channels.cache.find((c) => c.name?.toLowerCase().includes(q));
        if (byName) return byName;
    }
    return fallbackCurrent ? source.channel : null;
}

function resolveRole(source, args = [], optionName = 'role') {
    if (isInteraction(source)) {
        return source.options?.getRole?.(optionName) || null;
    }
    const raw = Array.isArray(args) ? args.join(' ').trim() : String(args || '').trim();
    if (!raw || !source.guild) return null;
    const first = Array.isArray(args) ? args[0] : raw.split(/\s+/)[0];
    const id = extractId(first);
    if (id) return source.guild.roles.cache.get(id) || null;
    const q = raw.toLowerCase();
    return source.guild.roles.cache.find((r) => r.name.toLowerCase() === q)
        || source.guild.roles.cache.find((r) => r.name.toLowerCase().includes(q))
        || null;
}

function resolveImageInput(source, args = [], user = null) {
    if (isInteraction(source)) {
        const attachment = source.options?.getAttachment?.('image');
        if (attachment?.url && String(attachment.contentType || '').startsWith('image/')) return attachment.url;
        const urlOpt = source.options?.getString?.('url');
        if (urlOpt && /^https?:\/\//i.test(urlOpt)) return urlOpt;
    } else {
        const attach = source.attachments?.first?.();
        if (attach?.url) return attach.url;
        const rawUrl = (args || []).find((arg) => /^https?:\/\//i.test(arg));
        if (rawUrl) return rawUrl;
    }
    if (user?.displayAvatarURL) {
        return user.displayAvatarURL({ extension: 'png', size: 512, forceStatic: true });
    }
    return null;
}

module.exports = {
    extractId,
    resolveUser,
    resolveMember,
    resolveChannel,
    resolveRole,
    resolveImageInput,
};
