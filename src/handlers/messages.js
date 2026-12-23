'use strict';

const emojis = require('../emojis');
const i18n = require('../core/i18n');
const stores = require('../core/stores');
const { isOwner } = require('../core/permissions');
const { handleAfkMessage } = require('../features/afk');
const { guardCommandAccess } = require('../features/commandRules');
const { say } = require('./guards');
const views = require('../ui/views');
const log = require('../core/logger').createLogger('messages');

function resolveCommand(client, rawName) {
    const name = rawName?.toLowerCase();
    if (!name) return null;
    const commandName = client.commands.has(name) ? name : client.aliases?.get(name);
    return commandName ? client.commands.get(commandName) : null;
}

function extractInvocation(message, client) {
    const content = message.content?.trim();
    if (!content) return null;

    const guildPrefix = stores.guildPrefix(message.guild.id);
    const botId = client.user?.id;
    const mentionPrefixes = botId ? [`<@${botId}>`, `<@!${botId}>`] : [];

    let matched = null;
    let usedNoPrefix = false;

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

    if (!matched && message.author?.id && stores.hasNoPrefix(message.author.id)) {
        usedNoPrefix = true;
        matched = '';
    }

    if (matched === null) return null;

    const body = content.slice(matched.length).trim();
    if (!body) return null;

    const parts = body.split(/\s+/);
    const rawName = parts.shift()?.toLowerCase();
    const command = resolveCommand(client, rawName);
    if (!command) return null;

    return { command, args: parts, prefix: guildPrefix, usedNoPrefix, invoked: rawName };
}

function isBareBotMention(message, client) {
    const botId = client.user?.id;
    if (!botId) return false;
    const trimmed = message.content?.trim();
    return trimmed === `<@${botId}>` || trimmed === `<@!${botId}>`;
}

async function onMessage(message) {
    if (!message.guild || message.author?.bot) return;

    const client = message.client;
    const invocation = extractInvocation(message, client);
    const isAfkCommand = invocation?.command?.data?.name === 'afk';

    await handleAfkMessage(message, { isAfkCommand }).catch((err) => log.warn('AFK message handling failed:', err.message));

    if (isBareBotMention(message, client)) {
        const prefix = stores.guildPrefix(message.guild.id);
        const lines = [
            views.withEmoji(emojis.verified, `Hey <@${message.author.id}>! My prefix here is \`${prefix}\`.`),
            views.withEmoji(emojis.helpCommands, `Run \`${prefix}help\` or \`/help\` to browse all commands.`),
        ];
        if (stores.hasNoPrefix(message.author.id)) {
            lines.push(views.withEmoji(emojis.helpPrefix, 'Your global **No-Prefix Access** is active.'));
        }
        await message.reply({
            components: [views.container().addTextDisplayComponents(views.text(lines.join('\n')))],
            flags: views.V2,
            allowedMentions: { parse: [], repliedUser: false },
        }).catch(() => undefined);
        return;
    }

    if (!invocation) return;

    if (!isOwner(message.author.id, client) && stores.isBlacklisted(message.author.id)) {
        const block = stores.getBlacklist(message.author.id);
        const reply = await say(
            message,
            `You are blacklisted from using this bot.${block?.reason ? ` Reason: **${block.reason}**` : ''}`,
            { emoji: emojis.cross },
        ).catch(() => null);
        if (reply?.delete) setTimeout(() => reply.delete().catch(() => undefined), 5000);
        return;
    }

    const { command, args, prefix, invoked } = invocation;
    if (!(await guardCommandAccess(message, command.data.name))) return;

    const t = i18n.forGuild(message.guild);
    const ctx = {
        client,
        manager: client.music,
        t,
        prefix,
        invoked,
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

module.exports = { onMessage, extractInvocation, isBareBotMention };
