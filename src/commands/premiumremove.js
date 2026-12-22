'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { requireOwner } = require('../core/permissions');
const { extractId } = require('../features/resolve');
const { guildLabel, resolvePremiumTarget } = require('../features/premium');
const { isInteraction, say } = require('../handlers/guards');
const { command } = require('./_shared');

async function applyRemove(source, { kind, id }) {
    if (kind === 'guild') {
        const removed = await stores.deleteGuildPremium(id);
        return removed
            ? say(source, `Removed **Server Premium** from ${guildLabel(source.client, id)}.`, { emoji: emojis.check })
            : say(source, `${guildLabel(source.client, id)} does not have active Premium.`, { emoji: emojis.info });
    }
    const removed = await stores.deleteUserPremium(id);
    return removed
        ? say(source, `Removed **User Premium** from <@${id}>.`, { emoji: emojis.check })
        : say(source, `<@${id}> does not have active User Premium.`, { emoji: emojis.info });
}

async function runPremiumRemove(source, args = []) {
    const auth = requireOwner(source, source.client, '`premiumremove`');
    if (!auth.ok) return auth.reply();

    if (isInteraction(source)) {
        const sub = source.options.getSubcommand();
        if (sub === 'user') {
            return applyRemove(source, { kind: 'user', id: source.options.getUser('user', true).id });
        }
        const rawGuild = source.options.getString('guild_id');
        const gid = rawGuild ? extractId(rawGuild) : source.guild.id;
        if (!gid) return say(source, 'Provide a valid Server ID.', { emoji: emojis.warn });
        return applyRemove(source, { kind: 'guild', id: gid });
    }

    const target = await resolvePremiumTarget(source, args);
    if (!target) {
        return say(source, 'Usage: `premiumremove @user` or `premiumremove server [guildId|here]`.', { emoji: emojis.info });
    }
    return applyRemove(source, { kind: target.kind, id: target.id });
}

module.exports = {
    category: 'premium',
    aliases: ['premove', 'removepremium', 'pdel'],
    data: command('premiumremove', 'Remove Premium from a user or server (Owner only)')
        .addSubcommand((sub) => sub
            .setName('user')
            .setDescription('Remove Premium from a user')
            .addUserOption((opt) => opt.setName('user').setDescription('Target user').setRequired(true)))
        .addSubcommand((sub) => sub
            .setName('server')
            .setDescription('Remove Premium from a server')
            .addStringOption((opt) => opt.setName('guild_id').setDescription('Target Server ID (defaults to current)').setRequired(false))),
    execute(interaction) {
        return runPremiumRemove(interaction);
    },
    executePrefix(message, args) {
        return runPremiumRemove(message, args);
    },
};
