'use strict';

const { buildSetupPayload, setAfkDirect, DEFAULT_REASON } = require('../features/afk');
const { actorOf, isInteraction, respond } = require('../handlers/guards');
const { command } = require('./_shared');

async function runAfk(source, args = []) {
    const actor = actorOf(source);
    if (isInteraction(source)) {
        const reason = source.options.getString('reason') || DEFAULT_REASON;
        const scope = source.options.getString('scope');
        if (scope === 'global' || scope === 'server') {
            return setAfkDirect(source, scope, reason);
        }
        return respond(source, buildSetupPayload(actor, reason));
    }

    const first = args[0]?.toLowerCase();
    if (first === 'global' || first === 'server') {
        const reason = args.slice(1).join(' ').trim() || DEFAULT_REASON;
        return setAfkDirect(source, first, reason);
    }

    const reason = args.join(' ').trim() || DEFAULT_REASON;
    return respond(source, buildSetupPayload(actor, reason));
}

module.exports = {
    category: 'afk',
    aliases: ['away'],
    data: command('afk', 'Set a global or server-only AFK status')
        .addStringOption((opt) => opt.setName('reason').setDescription('AFK reason').setMaxLength(400).setRequired(false))
        .addStringOption((opt) => opt
            .setName('scope')
            .setDescription('Global or this server only')
            .addChoices({ name: 'Global AFK', value: 'global' }, { name: 'Server AFK', value: 'server' })
            .setRequired(false)),
    execute(interaction) {
        return runAfk(interaction);
    },
    executePrefix(message, args) {
        return runAfk(message, args);
    },
};
