'use strict';

const MAX_PER_CHANNEL = 5;
const TTL_MS = 60 * 60 * 1000;

class SnipeStore {
    constructor() {
        this.channels = new Map();
    }

    record(message) {
        if (!message || message.partial || !message.guild || message.author?.bot) return;
        const attachments = [...(message.attachments?.values?.() || [])];
        const firstImage = attachments.find((a) => String(a.contentType || '').startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || ''))?.url || null;
        if (!message.content && !attachments.length) return;

        const entry = {
            channelId: message.channelId,
            content: message.content || '',
            authorId: message.author.id,
            authorTag: message.author.tag || message.author.username,
            authorName: message.member?.displayName || message.author.displayName || message.author.username,
            authorAvatar: message.author.displayAvatarURL?.({ size: 256 }) || null,
            image: firstImage,
            attachments: attachments.map((a) => ({ name: a.name || 'file', url: a.url })).slice(0, 5),
            timestamp: Date.now(),
        };

        const list = this.list(message.channelId);
        list.unshift(entry);
        if (list.length > MAX_PER_CHANNEL) list.length = MAX_PER_CHANNEL;
        this.channels.set(message.channelId, list);
    }

    list(channelId) {
        const cutoff = Date.now() - TTL_MS;
        const raw = this.channels.get(channelId) || [];
        const fresh = raw.filter((entry) => entry.timestamp > cutoff);
        if (fresh.length) this.channels.set(channelId, fresh);
        else this.channels.delete(channelId);
        return [...fresh];
    }

    get(channelId, index = 0) {
        const list = this.list(channelId);
        return list[index] || null;
    }

    clear(channelId) {
        return this.channels.delete(channelId);
    }
}

module.exports = { SnipeStore };
