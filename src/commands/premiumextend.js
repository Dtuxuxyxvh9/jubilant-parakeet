'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry } = require('../core/duration');
const { requireOwner } = require('../core/permissions');
const { extractId } = require('../features/resolve');
const { DURATION_HELP, parseAccessDuration, guildLabel, resolvePremiumTarget } = require('../features/premium');
const { actorOf, isInteraction, say } = require('../handlers/guards');
const { command } = require('./_shared');

async function applyExtend(source, { kind, id, durationRaw }) {
    const actor = actorOf(source);
    const parsed = parseAccessDuration(durationRaw, { defaultPermanent: false });
    if (!parsed.ok) return say(source, `Provide a valid duration to add. ${DURATION_HELP}`, { emoji: emojis.warn });

    if (kind === 'guild') {
        const res = await stores.setGuildPremium(id, { addedBy: actor.id, durationMs: parsed.ms, extend: true });
        return say(source, `Updated **Server Premium** for ${guildLabel(source.client, id)} — ${formatExpiry(res.record.expiresAt)}.`, { emoji: emojis.check });
    }

    const res = await stores.setUserPremium(id, { addedBy: actor.id, durationMs: parsed.ms, extend: true });
    return say(source, `Updated **User Premium** for <@${id}> — ${formatExpiry(res.record.expiresAt)}.`, { emoji: emojis.check });
}

async function runPremiumExtend(source, args = []) {
    const auth = requireOwner(source, source.client, '`premiumextend`');
    if (!auth.ok) return auth.reply();

    if (isInteraction(source)) {
        const sub = source.options.getSubcommand();
        const durationRaw = source.options.getString('duration', true);
        if (sub === 'user') {
            return applyExtend(source, { kind: 'user', id: source.options.getUser('user', true).id, durationRaw });
        }
        const rawGuild = source.options.getString('guild_id');
        const gid = rawGuild ? extractId(rawGuild) : source.guild.id;
        if (!gid) return say(source, 'Provide a valid Server ID.', { emoji: emojis.warn });
        return applyExtend(source, { kind: 'guild', id: gid, durationRaw });
    }

    const target = await resolvePremiumTarget(source, args);
    if (!target || !target.rest[0]) {
        return say(
            source,
            'Usage: `premiumextend @user <duration>` or `premiumextend server [guildId|here] <duration>`.\n' + DURATION_HELP,
            { emoji: emojis.info },
        );
    }
    return applyExtend(source, { kind: target.kind, id: target.id, durationRaw: target.rest[0] });
}

module.exports = {
    category: 'premium',
    aliases: ['pextend', 'extendpremium'],
    data: command('premiumextend', 'Extend an active User or Server Premium plan (Owner only)')
        .addSubcommand((sub) => sub
            .setName('user')
            .setDescription('Extend User Premium')
            .addUserOption((opt) => opt.setName('user').setDescription('Target user').setRequired(true))
            .addStringOption((opt) => opt.setName('duration').setDescription('Duration to add (e.g. 7d, 1m, permanent)').setRequired(true)))
        .addSubcommand((sub) => sub
            .setName('server')
            .setDescription('Extend Server Premium')
            .addStringOption((opt) => opt.setName('duration').setDescription('Duration to add (e.g. 7d, 1m, permanent)').setRequired(true))
            .addStringOption((opt) => opt.setName('guild_id').setDescription('Target Server ID (defaults to current)').setRequired(false))),
    execute(interaction) {
        return runPremiumExtend(interaction);
    },
    executePrefix(message, args) {
        return runPremiumExtend(message, args);
    },
};
