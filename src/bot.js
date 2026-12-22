'use strict';

const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');

const { ActivityType, Client, Events, GatewayIntentBits, Partials } = require('discord.js');
const config = require('./config');
const emojis = require('./emojis');
const { resolveBotEmojis } = require('./core/emojiResolver');
const logger = require('./core/logger');
const { loadCommands, buildAliases } = require('./commands');
const { MusicManager } = require('./music/manager');
const { SnipeStore } = require('./features/snipe');
const { GiveawayManager } = require('./features/giveaways');
const { startExpiryCleaner } = require('./features/expiry');
const { onInteraction } = require('./handlers/interactions');
const { onMessage } = require('./handlers/messages');

const log = logger.createLogger('bot');
logger.setDebug(config.debug);

function matchesGiveawayEmoji(reaction) {
    const emojiId = reaction?.emoji?.id;
    const gwyMatch = emojis.gwy?.match(/:(\d+)>/);
    if (gwyMatch && emojiId === gwyMatch[1]) return true;
    const name = String(reaction?.emoji?.name || '').toLowerCase();
    return name === 'giveaway' || name === '🎉';
}

function createClient() {
    const client = new Client({
        intents: [
            GatewayIntentBits.Guilds,
            GatewayIntentBits.GuildMembers,
            GatewayIntentBits.GuildVoiceStates,
            GatewayIntentBits.GuildMessages,
            GatewayIntentBits.GuildMessageReactions,
            GatewayIntentBits.MessageContent,
        ],
        partials: [Partials.Message, Partials.Channel, Partials.Reaction],
        presence: { activities: [{ name: config.bot.status, type: ActivityType.Listening }] },
    });

    client.emoji = emojis;
    client.commands = loadCommands();
    client.aliases = buildAliases(client.commands);
    client.commandIds = new Map();
    client.snipes = new SnipeStore();
    client.giveaways = new GiveawayManager(client);
    client.music = new MusicManager(client);

    let stopExpiry = null;

    client.on(Events.InteractionCreate, onInteraction);
    client.on(Events.MessageCreate, onMessage);
    client.on(Events.MessageDelete, (message) => {
        client.snipes.record(message);
    });
    client.on(Events.MessageReactionAdd, async (reaction, user) => {
        if (user?.bot) return;
        try {
            if (reaction.partial) await reaction.fetch();
            if (matchesGiveawayEmoji(reaction)) {
                await client.giveaways.addReactionEntry(reaction, user);
            }
        } catch (error) {
            log.warn('Reaction handling failed:', error.message);
        }
    });
    client.on(Events.VoiceStateUpdate, (oldState, newState) => {
        client.music.handleVoiceStateUpdate(oldState, newState).catch((error) => log.warn('Voice state handling failed:', error.message));
    });
    client.on(Events.Error, (error) => log.error('Client error:', error));
    client.on(Events.Warn, (message) => log.warn(message));

    client.once(Events.ClientReady, async (ready) => {
        log.ok(`Logged in as ${ready.user.tag} · ${ready.guilds.cache.size} servers on this shard`);
        await resolveBotEmojis(ready).catch((error) => log.warn('Could not resolve application emojis:', error.message));
        await ready.application.fetch().catch(() => undefined);
        client.giveaways.startLoop();
        stopExpiry = startExpiryCleaner(ready);
        try {
            const commands = await ready.application.commands.fetch(config.discord.guildId ? { guildId: config.discord.guildId } : {});
            for (const command of commands.values()) client.commandIds.set(command.name, command.id);
        } catch (error) {
            log.warn('Could not fetch command ids:', error.message);
        }
    });

    let stopping = null;
    client.shutdown = () => {
        stopping ??= (async () => {
            log.info('Shutting down...');
            client.giveaways.stop();
            stopExpiry?.();
            await client.music.shutdown().catch((error) => log.error('Music shutdown failed:', error));
            await client.destroy();
            return true;
        })();
        return stopping;
    };

    return client;
}

async function start() {
    if (!config.discord.token) {
        log.error('DISCORD_TOKEN is missing. Copy .env.example to .env and fill it in.');
        process.exit(1);
    }

    const client = createClient();
    const managed = Boolean(process.env.SHARDING_MANAGER);

    const exit = async (code) => {
        await client.shutdown();
        process.exit(code);
    };

    if (managed) {
        process.on('SIGINT', () => undefined);
        process.on('SIGTERM', () => undefined);
        if (process.send) process.on('disconnect', () => exit(0));
    } else {
        process.once('SIGINT', () => exit(0));
        process.once('SIGTERM', () => exit(0));
    }

    process.on('unhandledRejection', (reason) => log.error('Unhandled rejection:', reason));
    process.on('uncaughtException', (error) => {
        log.error('Uncaught exception:', error);
        exit(1);
    });

    await client.login(config.discord.token);
    return client;
}

if (require.main === module) start();

module.exports = { createClient, start };
