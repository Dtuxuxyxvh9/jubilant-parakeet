'use strict';

/**
 * Startup configuration check: Discord token, Lavalink nodes, and writable data directory.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../config');
const report = require('./report');

const SNOWFLAKE = /^\d{17,20}$/;
const TOKEN = /^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/;

const TOKEN_STEPS = [
    '1. Open https://discord.com/developers/applications and select your bot',
    '2. Go to "Bot" and press "Reset Token", then copy the token',
    '3. Paste it into the .env file in the bot folder:  DISCORD_TOKEN=your_token',
];

function ensureEnvFile(root = config.root) {
    const envFile = path.join(root, '.env');
    const jsonConfig = path.join(root, 'src', 'config.json');
    const example = path.join(root, '.env.example');
    if (fs.existsSync(envFile) || fs.existsSync(jsonConfig) || process.env.DISCORD_TOKEN) return false;
    if (!fs.existsSync(example)) return false;
    fs.copyFileSync(example, envFile);
    return true;
}

async function checkToken(token, fetchImpl = fetch) {
    try {
        const response = await fetchImpl('https://discord.com/api/v10/applications/@me', {
            headers: { Authorization: `Bot ${token}` },
            signal: AbortSignal.timeout(10_000),
        });
        if (response.status === 401) return { ok: false, reason: 'invalid' };
        if (!response.ok) return { ok: false, reason: 'unreachable', detail: `HTTP ${response.status}` };
        return { ok: true, application: await response.json() };
    } catch (error) {
        return { ok: false, reason: 'unreachable', detail: error.message };
    }
}

function canWrite(dir) {
    try {
        fs.mkdirSync(dir, { recursive: true });
        const probe = path.join(dir, `.write-test-${crypto.randomBytes(4).toString('hex')}`);
        fs.writeFileSync(probe, 'ok');
        fs.rmSync(probe);
        return true;
    } catch {
        return false;
    }
}

function validateNodes(nodes) {
    if (!Array.isArray(nodes) || !nodes.length) return false;
    return nodes.every((node) => node && typeof node.url === 'string' && node.url.trim() && typeof node.auth === 'string' && node.auth.trim());
}

async function run({ fetchImpl = fetch } = {}) {
    let problems = 0;
    const fail = (label, lines) => {
        problems++;
        report.fail(label, lines);
    };

    if (ensureEnvFile() && !config.discord.token) {
        fail('A .env file was created for you, but it still needs your bot token', TOKEN_STEPS);
        report.stop(problems);
    }

    const { token } = config.discord;
    if (!token) {
        fail('DISCORD_TOKEN is empty', TOKEN_STEPS);
    } else if (!TOKEN.test(token)) {
        fail('DISCORD_TOKEN does not look like a bot token', [
            'Copy the token again without spaces or quotes. It looks like: MTA1...xyz.Gh7k2a.abc...',
            ...TOKEN_STEPS,
        ]);
    } else {
        const result = await checkToken(token, fetchImpl);
        if (result.ok) {
            const app = result.application;
            const name = app.bot?.username ? `${app.bot.username}` : app.name;
            if (config.discord.clientId && config.discord.clientId !== app.id) {
                report.warn(`CLIENT_ID in .env (${config.discord.clientId}) belongs to another application`, [
                    `Using this bot's own id instead: ${app.id}. You can remove CLIENT_ID from .env.`,
                ]);
            }
            config.discord.clientId = app.id;
            process.env.CLIENT_ID = app.id;
            report.ok('Discord token', `${name} (application ${app.id})`);
        } else if (result.reason === 'invalid') {
            fail('Discord rejected DISCORD_TOKEN (wrong or reset token)', TOKEN_STEPS);
        } else if (!config.discord.clientId) {
            fail('Could not reach Discord to check the token', [
                `Reason: ${result.detail}`,
                'Check the internet connection of this machine.',
            ]);
        } else {
            report.warn('Could not reach Discord to check the token, trying anyway', [`Reason: ${result.detail}`]);
        }
    }

    if (config.discord.guildId && !SNOWFLAKE.test(config.discord.guildId)) {
        fail(`GUILD_ID "${config.discord.guildId}" is not a server id`, [
            'Leave GUILD_ID empty to register commands everywhere, or put a server id.',
        ]);
    }

    if (!validateNodes(config.lavalink.nodes)) {
        fail('No valid Lavalink node configured', [
            'Set LAVALINK_NAME, LAVALINK_URL, LAVALINK_AUTH, and LAVALINK_SECURE in .env (or NODES_JSON).',
        ]);
    } else {
        const summary = config.lavalink.nodes.map((n) => `${n.name || 'Node'} (${n.url})`).join(', ');
        report.ok('Lavalink nodes', summary);
    }

    if (!canWrite(config.dataDir)) {
        fail(`Cannot write to ${config.dataDir}`, ['Give your user write permission to the bot folder.']);
    }

    if (!config.spotify.clientId || !config.spotify.clientSecret) {
        report.info('Spotify API keys not set', 'optional: set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env for Spotify playlist resolution');
    }

    if (problems) report.stop(problems);
    console.log('');
}

module.exports = { run, ensureEnvFile, validateNodes, checkToken, TOKEN };
