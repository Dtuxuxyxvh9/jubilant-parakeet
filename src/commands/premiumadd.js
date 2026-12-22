'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry } = require('../core/duration');
const { requireOwner } = require('../core/permissions');
const { extractId } = require('../features/resolve');
const { DURATION_HELP, parseAccessDuration, guildLabel, resolvePremiumTarget } = require('../features/premium');
const { actorOf, isInteraction, say } = require('../handlers/guards');
const { command } = require('./_shared');

async function applyAdd(source, { kind, id, durationRaw, quota = 1 }) {
    const actor = actorOf(source);
    const parsed = parseAccessDuration(durationRaw, { defaultPermanent: true });
    if (!parsed.ok) return say(source, `Invalid duration format. ${DURATION_HELP}`, { emoji: emojis.warn });

    if (kind === 'guild') {
        const res = await stores.setGuildPremium(id, { addedBy: actor.id, durationMs: parsed.ms, extend: true });
        const verb = res.extended ? (res.record.expiresAt ? 'Extended' : 'Updated') : 'Granted';
        return say(source, `${verb} **Server Premium** for ${guildLabel(source.client, id)} (${formatExpiry(res.record.expiresAt)}).`, { emoji: emojis.check });
    }

    const res = await stores.setUserPremium(id, { addedBy: actor.id, durationMs: parsed.ms, serverQuota: quota, extend: true });
    const verb = res.extended ? (res.record.expiresAt ? 'Extended' : 'Updated') : 'Granted';
    return say(
        source,
        `${verb} **User Premium** for <@${id}> (\`${res.record.serverQuota}\` server slot${res.record.serverQuota > 1 ? 's' : ''}) — ${formatExpiry(res.record.expiresAt)}.`,
        { emoji: emojis.check },
    );
}

async function runPremiumAdd(source, args = []) {
    const auth = requireOwner(source, source.client, '`premiumadd`');
    if (!auth.ok) return auth.reply();

    if (isInteraction(source)) {
        const sub = source.options.getSubcommand();
        const durationRaw = source.options.getString('duration');
        if (sub === 'user') {
            const user = source.options.getUser('user', true);
            const quota = source.options.getInteger('quota') || 1;
            return applyAdd(source, { kind: 'user', id: user.id, durationRaw, quota });
        }
        const rawGuild = source.options.getString('guild_id');
        const gid = rawGuild ? extractId(rawGuild) : source.guild.id;
        if (!gid) return say(source, 'Provide a valid Server ID.', { emoji: emojis.warn });
        return applyAdd(source, { kind: 'guild', id: gid, durationRaw });
    }

    const target = await resolvePremiumTarget(source, args);
    if (!target) {
        return say(
            source,
            'Usage: `premiumadd @user [duration] [quota]` or `premiumadd server [guildId|here] [duration]`.\n' + DURATION_HELP,
            { emoji: emojis.info },
        );
    }
    const [durationRaw, quotaRaw] = target.rest;
    const quota = quotaRaw && /^\d+$/.test(quotaRaw) ? Math.max(1, Number.parseInt(quotaRaw, 10)) : 1;
    return applyAdd(source, { kind: target.kind, id: target.id, durationRaw, quota });
}

module.exports = {
    category: 'premium',
    aliases: ['padd', 'addpremium'],
    data: command('premiumadd', 'Grant Premium to a user or server (Owner only)')
        .addSubcommand((sub) => sub
            .setName('user')
            .setDescription('Grant Premium to a user')
            .addUserOption((opt) => opt.setName('user').setDescription('Target user').setRequired(true))
            .addStringOption((opt) => opt.setName('duration').setDescription('Duration (e.g. 30d, 1m, 1y, permanent)').setRequired(false))
            .addIntegerOption((opt) => opt.setName('quota').setDescription('Server claim slots (default 1)').setMinValue(1).setMaxValue(25).setRequired(false)))
        .addSubcommand((sub) => sub
            .setName('server')
            .setDescription('Grant Premium to a server')
            .addStringOption((opt) => opt.setName('guild_id').setDescription('Target Server ID (defaults to current server)').setRequired(false))
            .addStringOption((opt) => opt.setName('duration').setDescription('Duration (e.g. 30d, 1m, 1y, permanent)').setRequired(false))),
    execute(interaction) {
        return runPremiumAdd(interaction);
    },
    executePrefix(message, args) {
        return runPremiumAdd(message, args);
    },
};
