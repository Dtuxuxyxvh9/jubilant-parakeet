'use strict';

const http = require('node:http');
const path = require('node:path');
const { ShardingManager, RESTJSONErrorCodes } = require('discord.js');
const config = require('../config');
const logger = require('../core/logger');
const { deployCommands } = require('../deploy');
const preflight = require('./preflight');

const log = logger.createLogger('manager');
logger.setDebug(config.debug);

function startStatsServer(manager) {
    const port = config.server.port;
    const websiteOrigin = config.server.websiteOrigin;

    let latestStats = {
        online: false,
        guilds: 0,
        users: 0,
        updatedAt: null,
    };
    let refreshing = false;

    const refreshStats = async () => {
        if (refreshing) return;
        refreshing = true;
        try {
            const shardStats = await manager.broadcastEval((client) => {
                if (!client.isReady()) return { ready: false, guilds: 0, users: 0 };
                return {
                    ready: true,
                    guilds: client.guilds.cache.size,
                    users: client.guilds.cache.reduce((total, guild) => total + (guild.memberCount || 0), 0),
                };
            });
            const ready = shardStats.filter((item) => item && item.ready);
            const allReady = shardStats.length > 0 && ready.length === shardStats.length;
            latestStats = {
                online: allReady,
                guilds: ready.reduce((sum, item) => sum + item.guilds, 0),
                users: ready.reduce((sum, item) => sum + item.users, 0),
                updatedAt: new Date().toISOString(),
            };
        } catch (error) {
            log.warn(`Could not collect shard stats: ${error.message}`);
            latestStats = { ...latestStats, online: false };
        } finally {
            refreshing = false;
        }
    };

    const server = http.createServer((req, res) => {
        const origin = req.headers.origin;
        if (websiteOrigin && origin === websiteOrigin) {
            res.setHeader('Access-Control-Allow-Origin', websiteOrigin);
            res.setHeader('Vary', 'Origin');
        }
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');

        if (req.method === 'OPTIONS') {
            res.writeHead(204);
            return res.end();
        }
        if (req.method !== 'GET') {
            res.writeHead(405);
            return res.end(JSON.stringify({ error: 'Method not allowed' }));
        }
        if (req.url === '/health') {
            res.writeHead(200);
            return res.end(JSON.stringify({ ok: true }));
        }
        if (req.url === '/api/stats') {
            res.writeHead(200);
            return res.end(JSON.stringify(latestStats));
        }
        res.writeHead(404);
        return res.end(JSON.stringify({ error: 'Not found' }));
    });

    server.on('error', (error) => {
        log.warn(`Stats API error on port ${port}: ${error.message}`);
    });
    server.listen(port, '0.0.0.0', () => {
        log.ok(`Stats API listening on 0.0.0.0:${port}`);
    });
    server.unref();

    const timer = setInterval(refreshStats, 15_000);
    timer.unref();

    return { server, timer, refreshStats };
}

async function main() {
    await preflight.run();

    try {
        await deployCommands();
    } catch (error) {
        if (error.code === RESTJSONErrorCodes.MissingAccess || error.code === RESTJSONErrorCodes.UnknownGuild) {
            log.error(`Slash commands could not be registered in GUILD_ID ${config.discord.guildId}: the bot is not in that server.`);
        } else {
            log.error('Slash command registration failed:', error.message);
        }
    }

    const manager = new ShardingManager(path.join(__dirname, '..', 'bot.js'), {
        token: config.discord.token,
        totalShards: config.sharding.totalShards,
        shardList: config.sharding.shardList,
        mode: config.sharding.mode,
        respawn: config.sharding.respawn,
        execArgv: process.execArgv,
    });

    manager.on('shardCreate', (shard) => {
        log.info(`Launching shard ${shard.id}`);
        shard.on('death', (child) => log.warn(`Shard ${shard.id} exited (code ${child.exitCode ?? 'unknown'})${manager.respawn ? ', restarting' : ''}`));
        shard.on('error', (error) => log.error(`Shard ${shard.id} error:`, error));
    });

    const stats = startStatsServer(manager);

    let stopping = false;
    const stop = async () => {
        if (stopping) return;
        stopping = true;
        clearInterval(stats.timer);
        stats.server.close();
        manager.respawn = false;
        log.info('Stopping all shards...');
        await Promise.race([
            manager.broadcastEval((client) => client.shutdown?.()).catch(() => undefined),
            new Promise((resolve) => setTimeout(resolve, 10_000)),
        ]);
        for (const shard of manager.shards.values()) shard.kill();
        process.exit(0);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);

    await manager.spawn({
        amount: config.sharding.totalShards,
        delay: config.sharding.spawnDelay,
        timeout: config.sharding.spawnTimeout,
    });
    await stats.refreshStats();
    log.ok(`${manager.shards.size} shard(s) running`);
}

module.exports = {
    startStatsServer,
    main: () => main().catch((error) => {
        log.error('Failed to start:', error);
        process.exit(1);
    }),
};
