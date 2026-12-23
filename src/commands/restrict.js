'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const stores = require('../core/stores');
const { extractId, resolveChannel } = require('../features/resolve');
const { canManageCommandRules, resolveCommandName, commandAutocomplete } = require('../features/commandRules');
const { isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function sendRestrictionList(source, rules) {
    const entries = Object.entries(rules.restricted);
    if (!entries.length) {
        return say(source, 'No commands are currently restricted to specific channels.', { emoji: emojis.info });
    }
    const lines = entries.slice(0, 20).map(([cmd, channels], i) => {
        const chText = channels.map((id) => `<#${id}>`).join(', ');
        return `\`${i + 1}.\` \`/${cmd}\` → ${chText}`;
    });
    const extra = entries.length > 20 ? `\n-# Showing first 20 of ${entries.length} restricted commands` : '';
    const c = views.container()
        .addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.lock, `Channel-Restricted Commands [${entries.length}]`)}`))
        .addSeparatorComponents(views.separator())
        .addTextDisplayComponents(views.text(lines.join('\n') + extra));
    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

async function runRestrict(source, ctx, args = []) {
    if (!canManageCommandRules(source)) {
        return say(source, 'You need **Manage Server** permission to manage command restrictions.', { emoji: emojis.warn });
    }

    const guildId = source.guild.id;
    let action = 'list';
    let cmdRaw = null;
    let channelArg = null;
    let resolvedChannel = null;

    if (isInteraction(source)) {
        action = source.options.getSubcommand();
        cmdRaw = source.options.getString('command');
        resolvedChannel = source.options.getChannel('channel');
    } else if (args.length) {
        const first = args[0].toLowerCase();
        if (ctx?.invoked === 'unrestrict') {
            action = 'remove';
            cmdRaw = args[0];
            channelArg = args[1];
        } else if (['add', 'set', 'allow', 'only'].includes(first)) {
            action = 'add';
            cmdRaw = args[1];
            channelArg = args[2];
        } else if (['remove', 'rem', 'del', 'rm', 'unrestrict'].includes(first)) {
            action = 'remove';
            cmdRaw = args[1];
            channelArg = args[2];
        } else if (['clear', 'reset'].includes(first)) {
            action = 'clear';
            cmdRaw = args[1];
        } else if (['list', 'show'].includes(first)) {
            action = 'list';
        } else {
            // Quick usage: `.restrict <command> [#channel]`
            action = 'add';
            cmdRaw = args[0];
            channelArg = args[1];
        }

        if (channelArg && channelArg.toLowerCase() !== 'all') {
            resolvedChannel = resolveChannel(source, [channelArg], 'channel', { fallbackCurrent: false });
            if (!resolvedChannel) {
                return say(source, `Could not find channel \`${channelArg}\`.`, { emoji: emojis.warn });
            }
        }
    }

    if (action === 'list') {
        return sendRestrictionList(source, stores.getCommandRules(guildId));
    }

    if (action === 'clear') {
        if (cmdRaw) {
            const cmdName = resolveCommandName(source.client, cmdRaw);
            if (!cmdName) return say(source, `Unknown command \`${cmdRaw}\`.`, { emoji: emojis.warn });
            const { removed } = await stores.unrestrictCommandChannel(guildId, cmdName, null);
            return removed
                ? say(source, `Cleared all channel restrictions for \`/${cmdName}\`.`, { emoji: emojis.check })
                : say(source, `\`/${cmdName}\` has no active channel restrictions.`, { emoji: emojis.info });
        }
        const cleared = await stores.clearRestrictedCommands(guildId);
        return say(source, `Cleared channel restrictions from \`${cleared}\` command${cleared === 1 ? '' : 's'}.`, { emoji: emojis.check });
    }

    if (!cmdRaw) {
        const p = ctx?.prefix || '.';
        return say(
            source,
            `Specify a command. Quick usage: \`${p}restrict <command> [#channel]\` or \`${p}restrict remove <command> [#channel]\`.`,
            { emoji: emojis.warn },
        );
    }

    const cmdName = resolveCommandName(source.client, cmdRaw);
    if (!cmdName) return say(source, `Unknown command \`${cmdRaw}\`.`, { emoji: emojis.warn });
    if (stores.PROTECTED_COMMANDS.has(cmdName)) {
        return say(source, `Command \`/${cmdName}\` cannot be restricted so admins never get locked out.`, { emoji: emojis.cross });
    }

    const targetChannel = resolvedChannel || source.channel;

    if (action === 'add') {
        const { added, channels } = await stores.restrictCommandChannel(guildId, cmdName, targetChannel.id);
        const listText = channels.map((id) => `<#${id}>`).join(', ');
        return say(
            source,
            added
                ? `Restricted \`/${cmdName}\` to ${listText}.`
                : `\`/${cmdName}\` is already restricted to <#${targetChannel.id}> (allowed: ${listText}).`,
            { emoji: emojis.lock || emojis.check },
        );
    }

    if (action === 'remove') {
        const removeAllForCmd = !channelArg && !resolvedChannel;
        const targetId = removeAllForCmd || channelArg?.toLowerCase() === 'all' ? null : targetChannel.id;
        if (!removeAllForCmd && channelArg && channelArg.toLowerCase() !== 'all' && !extractId(channelArg) && !resolvedChannel) {
            return say(source, `Could not find channel \`${channelArg}\`.`, { emoji: emojis.warn });
        }
        const { removed, channels } = await stores.unrestrictCommandChannel(guildId, cmdName, targetId);
        if (!removed) {
            return say(
                source,
                targetId
                    ? `\`/${cmdName}\` is not restricted to <#${targetId}>.`
                    : `\`/${cmdName}\` has no channel restrictions.`,
                { emoji: emojis.info },
            );
        }
        return say(
            source,
            channels.length
                ? `Removed <#${targetId}> from \`/${cmdName}\`. Still restricted to: ${channels.map((id) => `<#${id}>`).join(', ')}.`
                : `Removed all channel restrictions from \`/${cmdName}\`. It now works in all channels.`,
            { emoji: emojis.unlock || emojis.check },
        );
    }

    return sendRestrictionList(source, stores.getCommandRules(guildId));
}

module.exports = {
    category: 'settings',
    aliases: ['restrictcmd', 'onlychannel', 'allowchannel', 'unrestrict'],
    data: command('restrict', 'Restrict a command so it only works in specific channel(s)')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addSubcommand((sub) => sub
            .setName('add')
            .setDescription('Restrict a command to a channel (can add multiple channels)')
            .addStringOption((opt) => opt.setName('command').setDescription('Command to restrict').setAutocomplete(true).setRequired(true))
            .addChannelOption((opt) => opt.setName('channel').setDescription('Allowed channel (defaults to current channel)').setRequired(false)))
        .addSubcommand((sub) => sub
            .setName('remove')
            .setDescription('Remove a channel restriction (or all if channel omitted)')
            .addStringOption((opt) => opt.setName('command').setDescription('Command to unrestrict').setAutocomplete(true).setRequired(true))
            .addChannelOption((opt) => opt.setName('channel').setDescription('Specific channel to remove (omit to clear command)').setRequired(false)))
        .addSubcommand((sub) => sub
            .setName('clear')
            .setDescription('Clear channel restrictions for one command or all commands')
            .addStringOption((opt) => opt.setName('command').setDescription('Optional command (omit to clear all)').setAutocomplete(true).setRequired(false)))
        .addSubcommand((sub) => sub
            .setName('list')
            .setDescription('List all channel-restricted commands in this server')),
    autocomplete(interaction) {
        return commandAutocomplete(interaction);
    },
    execute(interaction, ctx) {
        return runRestrict(interaction, ctx);
    },
    executePrefix(message, args, ctx) {
        return runRestrict(message, ctx, args);
    },
};
