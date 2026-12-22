'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Collection } = require('discord.js');

function loadCommands() {
    const commands = new Collection();
    for (const file of fs.readdirSync(__dirname).sort()) {
        if (!file.endsWith('.js') || file.startsWith('_') || file === 'index.js') continue;
        const command = require(path.join(__dirname, file));
        if (!command?.data || typeof command.execute !== 'function') {
            throw new Error(`Invalid command module: ${file}`);
        }
        if (commands.has(command.data.name)) {
            throw new Error(`Duplicate command name: ${command.data.name}`);
        }
        commands.set(command.data.name, command);
    }
    return commands;
}

function buildAliases(commands) {
    const aliases = new Collection();
    for (const command of commands.values()) {
        for (const alias of command.aliases || []) {
            const key = String(alias).toLowerCase();
            if (key && !commands.has(key) && !aliases.has(key)) {
                aliases.set(key, command.data.name);
            }
        }
    }
    return aliases;
}

module.exports = { loadCommands, buildAliases };
