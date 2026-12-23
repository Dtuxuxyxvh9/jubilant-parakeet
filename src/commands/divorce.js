'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { actorOf, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runDivorce(source) {
    const actor = actorOf(source);
    const rel = stores.getRelationship(actor.id);
    if (!rel.spouseId) {
        return say(source, 'You are not currently married.', { emoji: emojis.info });
    }

    const partnerId = await stores.divorceUsers(actor.id);
    const c = views.container()
        .addTextDisplayComponents(views.text(
            `### ${views.withEmoji(emojis.remove, 'Divorced')}\n<@${actor.id}> and <@${partnerId}> are no longer married.`,
        ));
    return respond(source, { components: [c], flags: views.V2, allowedMentions: { users: [actor.id, partnerId], repliedUser: false } });
}

module.exports = {
    category: 'fun',
    aliases: ['breakup'],
    data: command('divorce', 'End your current marriage'),
    execute(interaction) {
        return runDivorce(interaction);
    },
    executePrefix(message) {
        return runDivorce(message);
    },
};
