'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { resolveUser } = require('../features/resolve');
const { buildStatusCard, createProposal } = require('../features/relationships');
const { actorOf, respond, say } = require('../handlers/guards');
const { command } = require('./_shared');

async function runMarry(source, args = []) {
    const actor = actorOf(source);
    const target = await resolveUser(source, args, 'user', { allowSelf: false, allowReply: true });

    if (!target) {
        const rel = stores.getRelationship(actor.id);
        return respond(source, buildStatusCard(actor, rel));
    }

    if (target.bot) return say(source, 'You cannot marry a bot!', { emoji: emojis.warn });
    if (target.id === actor.id) return say(source, 'You cannot marry yourself!', { emoji: emojis.warn });

    const actorRel = stores.getRelationship(actor.id);
    if (actorRel.spouseId) {
        return say(source, `You are already married to <@${actorRel.spouseId}>! Use \`divorce\` first.`, { emoji: emojis.warn });
    }
    if (actorRel.parents.includes(target.id) || actorRel.children.includes(target.id)) {
        return say(source, 'You cannot marry a family member!', { emoji: emojis.warn });
    }

    const targetRel = stores.getRelationship(target.id);
    if (targetRel.spouseId) {
        return say(source, `<@${target.id}> is already married to <@${targetRel.spouseId}>!`, { emoji: emojis.warn });
    }

    return respond(source, createProposal({ type: 'marry', proposer: actor, target }));
}

module.exports = {
    category: 'fun',
    aliases: ['propose'],
    data: command('marry', 'Propose marriage to someone or view your status')
        .addUserOption((opt) => opt.setName('user').setDescription('User to propose to').setRequired(false)),
    execute(interaction) {
        return runMarry(interaction);
    },
    executePrefix(message, args) {
        return runMarry(message, args);
    },
};
