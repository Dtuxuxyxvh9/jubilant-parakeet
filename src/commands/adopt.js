'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { resolveUser } = require('../features/resolve');
const { buildStatusCard, createProposal } = require('../features/relationships');
const { actorOf, respond, say } = require('../handlers/guards');
const { command } = require('./_shared');

async function runAdopt(source, args = []) {
    const actor = actorOf(source);
    const target = await resolveUser(source, args, 'user', { allowSelf: false, allowReply: true });

    if (!target) {
        const rel = stores.getRelationship(actor.id);
        return respond(source, buildStatusCard(actor, rel));
    }

    if (target.bot) return say(source, 'You cannot adopt a bot!', { emoji: emojis.warn });
    if (target.id === actor.id) return say(source, 'You cannot adopt yourself!', { emoji: emojis.warn });

    const actorRel = stores.getRelationship(actor.id);
    if (actorRel.children.includes(target.id)) {
        return say(source, `You have already adopted <@${target.id}>!`, { emoji: emojis.info });
    }
    if (actorRel.spouseId === target.id || actorRel.parents.includes(target.id)) {
        return say(source, 'You cannot adopt your partner or parent!', { emoji: emojis.warn });
    }
    if (actorRel.children.length >= 10) {
        return say(source, 'You have reached the maximum of 10 adopted children!', { emoji: emojis.warn });
    }

    const targetRel = stores.getRelationship(target.id);
    if (targetRel.parents.length >= 2) {
        return say(source, `<@${target.id}> already has 2 parents!`, { emoji: emojis.warn });
    }

    return respond(source, createProposal({ type: 'adopt', proposer: actor, target }));
}

module.exports = {
    category: 'fun',
    data: command('adopt', 'Send an adoption request to a user or view your family')
        .addUserOption((opt) => opt.setName('user').setDescription('User to adopt').setRequired(false)),
    execute(interaction) {
        return runAdopt(interaction);
    },
    executePrefix(message, args) {
        return runAdopt(message, args);
    },
};
