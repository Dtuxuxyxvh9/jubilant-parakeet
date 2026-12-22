'use strict';

const { InteractionContextType, SlashCommandBuilder } = require('discord.js');
const i18n = require('../core/i18n');
const actions = require('../music/actions');
const { checkVoice, say } = require('../handlers/guards');

function command(name, description) {
    return new SlashCommandBuilder()
        .setName(name)
        .setDescription(description)
        .setDescriptionLocalizations(i18n.localizations(`commands.${name}.description`))
        .setContexts(InteractionContextType.Guild);
}

async function queueAction(source, ctx, run) {
    const { t, manager } = ctx;
    const check = checkVoice(source, manager, t);
    if (check.error) return say(source, check.error, { emoji: check.emoji });
    const outcome = await actions.safely(() => run(check.queue, t), t);
    if (outcome.ok) manager.changed(check.queue);
    return say(source, outcome.message, { emoji: outcome.emoji });
}

module.exports = { command, queueAction };
