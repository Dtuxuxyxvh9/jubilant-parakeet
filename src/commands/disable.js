'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const stores = require('../core/stores');
const { resolveChannel } = require('../features/resolve');
const { canManageCommandRules, resolveCommandName, commandAutocomplete } = require('../features/commandRules');
const { isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function sendDisabledList(source, rules) {
    const entries = Object.entries(rules.disabled);
    if (!entries.length) {
        return say(source, 'No commands are currently disabled in this server.', { emoji: emojis.info });
    }
    const lines = entries.slice(0, 20).map(([cmd, scopes], i) => {
        const scopeText = scopes.includes('*')
            ? '**All channels**'
            : scopes.map((id) => `<#${id}>`).join(', ');
        return `\`${i + 1}.\` \`/${cmd}\` — ${scopeText}`;
    });
    const extra = entries.length > 20 ? `\n-# Showing first 20 of ${entries.length} disabled commands` : '';
    const c = views.container()
        .addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.catSecurity, `Disabled Commands [${entries.length}]`)}`))
        .addSeparatorComponents(views.separator())
        .addTextDisplayComponents(views.text(lines.join('\n') + extra));
    return respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });
}

async function runDisable(source, ctx, args = []) {
    if (!canManageCommandRules(source)) {
        return say(source, 'You need **Manage Server** permission to disable or enable commands.', { emoji: emojis.warn });
    }

    const guildId = source.guild.id;
    let action = 'list';
    let cmdRaw = null;
    let scopeAll = false;
    let resolvedChannel = null;

    if (isInteraction(source)) {
        action = source.options.getSubcommand();
        cmdRaw = source.options.getString('command');
        resolvedChannel = source.options.getChannel('channel');
        scopeAll = action === 'server' || Boolean(source.options.getBoolean('all_channels'));
    } else if (args.length) {
        const first = args[0].toLowerCase();
        let targetArg = null;
        if (['enable', 'enablecmd'].includes(ctx?.invoked)) {
            action = 'enable';
            cmdRaw = args[0];
            targetArg = args[1];
        } else if (['enable', 'remove', 'rm', 'unblock'].includes(first)) {
            action = 'enable';
            cmdRaw = args[1];
            targetArg = args[2];
        } else if (['clear', 'reset'].includes(first)) {
            action = 'clear';
        } else if (['list', 'show'].includes(first)) {
            action = 'list';
        } else if (['server', 'global', 'all'].includes(first)) {
            action = 'server';
            cmdRaw = args[1];
            scopeAll = true;
        } else if (['channel', 'ch'].includes(first)) {
            action = 'channel';
            cmdRaw = args[1];
            targetArg = args[2];
        } else {
            // Quick usage: `.disable <command> [#channel|all]` (defaults to current channel!)
            action = 'channel';
            cmdRaw = args[0];
            targetArg = args[1];
        }

        if (targetArg) {
            if (['all', 'server', 'everywhere', '*'].includes(targetArg.toLowerCase())) {
                scopeAll = true;
            } else {
                resolvedChannel = resolveChannel(source, [targetArg], 'channel', { fallbackCurrent: false });
                if (!resolvedChannel) return say(source, `Could not find channel \`${targetArg}\`.`, { emoji: emojis.warn });
            }
        }
    }

    if (action === 'list') {
        return sendDisabledList(source, stores.getCommandRules(guildId));
    }

    if (action === 'clear') {
        const count = await stores.clearDisabledCommands(guildId);
        return say(source, `Re-enabled all \`${count}\` disabled command${count === 1 ? '' : 's'} in this server.`, { emoji: emojis.check });
    }

    if (!cmdRaw) {
        const p = ctx?.prefix || '.';
        return say(
            source,
            `Specify a command. Quick usage: \`${p}disable <command> [#channel|all]\` or \`${p}enable <command> [#channel|all]\`.`,
            { emoji: emojis.warn },
        );
    }

    const cmdName = resolveCommandName(source.client, cmdRaw);
    if (!cmdName) return say(source, `Unknown command \`${cmdRaw}\`.`, { emoji: emojis.warn });
    if (stores.PROTECTED_COMMANDS.has(cmdName)) {
        return say(source, `Command \`/${cmdName}\` cannot be disabled so admins never get locked out.`, { emoji: emojis.cross });
    }

    if (action === 'enable') {
        const disabledScopes = stores.getCommandRules(guildId).disabled[cmdName] || [];
        const enableServerWide = scopeAll || (!resolvedChannel && (isInteraction(source) || disabledScopes.includes('*')));
        const scope = enableServerWide ? '*' : (resolvedChannel?.id || source.channel.id);
        const { changed, scopes } = await stores.enableCommand(guildId, cmdName, scope);
        if (!changed) {
            return say(source, `\`/${cmdName}\` is not disabled in ${scope === '*' ? 'this server' : `<#${scope}>`}.`, { emoji: emojis.info });
        }
        return say(
            source,
            scopes.length
                ? `Re-enabled \`/${cmdName}\` in <#${scope}> (still disabled in: ${scopes.map((id) => `<#${id}>`).join(', ')}).`
                : `Re-enabled \`/${cmdName}\`${scope === '*' ? ' across the entire server' : ` in <#${scope}>`}.`,
            { emoji: emojis.unlock || emojis.check },
        );
    }

    // Disable in server or specific channel
    const scope = scopeAll ? '*' : (resolvedChannel?.id || source.channel.id);
    const { changed } = await stores.disableCommand(guildId, cmdName, scope);
    if (scope === '*') {
        return say(
            source,
            changed
                ? `Disabled \`/${cmdName}\` across **all channels** in this server.`
                : `\`/${cmdName}\` is already disabled across this server.`,
            { emoji: emojis.lock || emojis.check },
        );
    }

    return say(
        source,
        changed
            ? `Disabled \`/${cmdName}\` in <#${scope}>.`
            : `\`/${cmdName}\` is already disabled in <#${scope}>.`,
        { emoji: emojis.lock || emojis.check },
    );
}

module.exports = {
    category: 'settings',
    aliases: ['disablecmd', 'enable', 'enablecmd', 'blockcmd'],
    data: command('disable', 'Disable a command in a specific channel or server-wide')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addSubcommand((sub) => sub
            .setName('channel')
            .setDescription('Disable a command in one channel (defaults to current channel)')
            .addStringOption((opt) => opt.setName('command').setDescription('Command to disable').setAutocomplete(true).setRequired(true))
            .addChannelOption((opt) => opt.setName('channel').setDescription('Channel to disable it in (defaults to current)').setRequired(false)))
        .addSubcommand((sub) => sub
            .setName('server')
            .setDescription('Disable a command across every channel in this server')
            .addStringOption((opt) => opt.setName('command').setDescription('Command to disable server-wide').setAutocomplete(true).setRequired(true)))
        .addSubcommand((sub) => sub
            .setName('enable')
            .setDescription('Re-enable a disabled command')
            .addStringOption((opt) => opt.setName('command').setDescription('Command to re-enable').setAutocomplete(true).setRequired(true))
            .addChannelOption((opt) => opt.setName('channel').setDescription('Specific channel (omit to re-enable everywhere)').setRequired(false))
            .addBooleanOption((opt) => opt.setName('all_channels').setDescription('Re-enable in all channels').setRequired(false)))
        .addSubcommand((sub) => sub
            .setName('clear')
            .setDescription('Re-enable all disabled commands in this server'))
        .addSubcommand((sub) => sub
            .setName('list')
            .setDescription('List all disabled commands in this server')),
    autocomplete(interaction) {
        return commandAutocomplete(interaction);
    },
    execute(interaction, ctx) {
        return runDisable(interaction, ctx);
    },
    executePrefix(message, args, ctx) {
        return runDisable(message, ctx, args);
    },
};
