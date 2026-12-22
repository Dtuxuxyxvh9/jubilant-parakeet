'use strict';

const emojis = require('../emojis');
const i18n = require('../core/i18n');
const stores = require('../core/stores');
const { say } = require('./guards');
const log = require('../core/logger').createLogger('messages');

function extractInvocation(message, client) {
    const content = message.content?.trim();
    if (!content) return null;

    const guildPrefix = stores.guildPrefix(message.guild.id);
    const botId = client.user?.id;
    const mentionPrefixes = botId ? [`<@${botId}>`, `<@!${botId}>`] : [];

    let matched = null;
    if (content.startsWith(guildPrefix)) {
        matched = guildPrefix;
    } else {
        for (const mention of mentionPrefixes) {
            if (content.startsWith(mention)) {
                matched = mention;
                break;
            }
        }
    }

    if (!matched) return null;
    const body = content.slice(matched.length).trim();
    if (!body) return null;

    const parts = body.split(/\s+/);
    const rawName = parts.shift()?.toLowerCase();
    if (!rawName) return null;

    const commandName = client.commands.has(rawName) ? rawName : client.aliases?.get(rawName);
    const command = commandName ? client.commands.get(commandName) : null;
    if (!command) return null;

    return { command, args: parts, prefix: guildPrefix };
}

async function onMessage(message) {
    if (!message.guild || message.author?.bot) return;
    const invocation = extractInvocation(message, message.client);
    if (!invocation) return;

    const { command, args, prefix } = invocation;
    const t = i18n.forGuild(message.guild);
    const ctx = {
        client: message.client,
        manager: message.client.music,
        t,
        prefix,
        isPrefix: true,
    };

    try {
        if (typeof command.executePrefix === 'function') {
            await command.executePrefix(message, args, ctx);
        } else {
            await command.execute(message, ctx, args);
        }
    } catch (error) {
        log.error(`Prefix command ${command.data.name} failed:`, error);
        await say(message, t('buttonhandler.processing_error'), { emoji: emojis.cross }).catch(() => undefined);
    }
}

module.exports = { onMessage, extractInvocation };
