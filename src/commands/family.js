'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { resolveUser } = require('../features/resolve');
const { buildStatusCard } = require('../features/relationships');
const { actorOf, isInteraction, respond, say } = require('../handlers/guards');
const { command } = require('./_shared');

async function runFamily(source, ctx, args = []) {
    const actor = actorOf(source);
    const isDisown = isInteraction(source)
        ? source.options.getString('action') === 'disown'
        : ['disown', 'remove', 'leave'].includes(args[0]?.toLowerCase()) || ctx?.invoked === 'disown';

    if (isDisown) {
        const cleanArgs = ['disown', 'remove', 'leave'].includes(args[0]?.toLowerCase()) ? args.slice(1) : args;
        const target = await resolveUser(source, cleanArgs, 'user', { allowSelf: false, allowReply: true });
        if (!target) return say(source, 'Specify the child or parent to remove.', { emoji: emojis.warn });

        const rel = stores.getRelationship(actor.id);
        if (rel.children.includes(target.id)) {
            await stores.disownUser(actor.id, target.id);
            return say(source, `<@${target.id}> has been removed from your adopted children.`, { emoji: emojis.check });
        }
        if (rel.parents.includes(target.id)) {
            await stores.disownUser(target.id, actor.id);
            return say(source, `You left <@${target.id}> as your parent.`, { emoji: emojis.check });
        }
        return say(source, `<@${target.id}> is not in your parent/child list.`, { emoji: emojis.info });
    }

    const target = await resolveUser(source, args, 'user', { allowSelf: true, allowReply: true });
    return respond(source, buildStatusCard(target, stores.getRelationship(target.id)));
}

module.exports = {
    category: 'fun',
    aliases: ['relatives', 'disown'],
    data: command('family', 'View your marriage/adoption family tree or disown a child/parent')
        .addUserOption((opt) => opt.setName('user').setDescription('Target user').setRequired(false))
        .addStringOption((opt) => opt
            .setName('action')
            .setDescription('Optional action')
            .addChoices({ name: 'View Family', value: 'view' }, { name: 'Disown / Leave Parent', value: 'disown' })
            .setRequired(false)),
    execute(interaction, ctx) {
        return runFamily(interaction, ctx);
    },
    executePrefix(message, args, ctx) {
        return runFamily(message, ctx, args);
    },
};
