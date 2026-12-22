'use strict';

require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { Locale, InteractionContextType } = require('discord.js');
const { loadCommands, buildAliases } = require('../src/commands');
const { commandBodies } = require('../src/deploy');

const locales = new Set(Object.values(Locale));
const VALID_CATEGORIES = new Set([
    'playback',
    'queue',
    'favourites',
    'settings',
    'utility',
    'fun',
    'afk',
    'image',
    'giveaway',
    'premium',
    'owner',
]);

test('all commands serialize and respect Discord limits', () => {
    const bodies = commandBodies();
    assert.ok(bodies.length >= 80 && bodies.length <= 100, `Expected 80..100 commands for Discord global limit, got ${bodies.length}`);
    const names = new Set();
    for (const body of bodies) {
        assert.match(body.name, /^[a-z0-9_-]{1,32}$/);
        assert.ok(!names.has(body.name), `Duplicate command name: ${body.name}`);
        names.add(body.name);
        assert.ok(body.description.length >= 1 && body.description.length <= 100, body.name);
        assert.deepEqual(body.contexts, [InteractionContextType.Guild]);
        for (const [locale, text] of Object.entries(body.description_localizations || {})) {
            assert.ok(locales.has(locale), `${body.name}: bad locale ${locale}`);
            assert.ok(text.length <= 100);
        }
        for (const option of body.options || []) {
            assert.ok(option.description.length <= 100, `${body.name}.${option.name}`);
            for (const [locale] of Object.entries(option.description_localizations || {})) assert.ok(locales.has(locale));
        }
    }
    assert.ok(JSON.stringify(bodies).length < 8000 * bodies.length);
});

test('every command has a valid category, execute handler, and collision-free prefix aliases', () => {
    const commands = loadCommands();
    const seenAliases = new Map();
    for (const command of commands.values()) {
        assert.ok(VALID_CATEGORIES.has(command.category), `Invalid category on ${command.data.name}: ${command.category}`);
        assert.equal(typeof command.execute, 'function', command.data.name);
        for (const alias of command.aliases || []) {
            const key = String(alias).toLowerCase();
            assert.ok(!commands.has(key), `Alias "${key}" on ${command.data.name} collides with a command name`);
            assert.ok(!seenAliases.has(key), `Alias "${key}" duplicated on ${seenAliases.get(key)} and ${command.data.name}`);
            seenAliases.set(key, command.data.name);
        }
    }
    assert.equal(typeof commands.get('play').autocomplete, 'function');
    const aliases = buildAliases(commands);
    assert.equal(aliases.get('p'), 'play');
    assert.equal(aliases.get('np'), 'nowplaying');
    assert.equal(aliases.get('24/7'), '247');
    assert.equal(aliases.get('fav'), 'like');
    assert.equal(aliases.get('prefix'), 'setprefix');
    assert.equal(aliases.get('bi'), 'botinfo');
    assert.equal(aliases.get('si'), 'serverinfo');
    assert.equal(aliases.get('ui'), 'userinfo');
    assert.equal(aliases.get('av'), 'avatar');
    assert.equal(aliases.get('nop'), 'nopaccess');
    assert.equal(aliases.get('prem'), 'premium');
    assert.equal(aliases.get('branding'), 'botprofile');
    assert.equal(aliases.get('joinedat'), 'joined-at');
    assert.equal(aliases.get('restrictcmd'), 'restrict');
    assert.equal(aliases.get('enable'), 'disable');
});

test('admin settings commands require Manage Server by default', () => {
    for (const name of ['language', '247', 'setprefix', 'restrict', 'disable']) {
        const body = commandBodies().find((b) => b.name === name);
        assert.equal(body.default_member_permissions, String(1n << 5n), name);
    }
});
