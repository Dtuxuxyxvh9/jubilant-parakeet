'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatRelativeDuration } = require('../core/duration');
const { requireOwner } = require('../core/permissions');
const { DURATION_HELP, parseAccessDuration } = require('../features/premium');
const { actorOf, isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runPremiumGen(source, args = []) {
    const auth = requireOwner(source, source.client, '`premiumgen`');
    if (!auth.ok) return auth.reply();

    const actor = actorOf(source);
    let target = 'user';
    let durationRaw = '30d';
    let amount = 1;
    let quota = 1;

    if (isInteraction(source)) {
        target = source.options.getString('type') || 'user';
        durationRaw = source.options.getString('duration') || '30d';
        amount = source.options.getInteger('count') || 1;
        quota = source.options.getInteger('quota') || 1;
    } else {
        for (const arg of args) {
            const low = arg.toLowerCase();
            if (['user', 'guild', 'server'].includes(low)) {
                target = low === 'server' ? 'guild' : low;
            } else if (/^\d+$/.test(low)) {
                const num = Number.parseInt(low, 10);
                if (amount === 1 && num <= 10) amount = Math.max(1, num);
                else quota = Math.max(1, Math.min(25, num));
            } else {
                durationRaw = arg;
            }
        }
    }

    const parsed = parseAccessDuration(durationRaw, { defaultPermanent: true });
    if (!parsed.ok) return say(source, `Invalid duration format. ${DURATION_HELP}`, { emoji: emojis.warn });

    const count = Math.max(1, Math.min(10, amount));
    const generated = [];
    for (let i = 0; i < count; i++) {
        generated.push(await stores.createPremiumCode({
            target,
            durationMs: parsed.ms,
            serverQuota: quota,
            createdBy: actor.id,
        }));
    }

    const durLabel = parsed.ms ? formatRelativeDuration(parsed.ms) : 'Permanent';
    const c = views.container();
    c.addTextDisplayComponents(views.text(
        `### ${views.withEmoji(emojis.vip, `Generated ${count} Premium Code${count > 1 ? 's' : ''}`)}\n`
        + `${views.withEmoji(emojis.dot, `**Type:** \`${target}\` · **Duration:** \`${durLabel}\``)}`
        + (target === 'user' ? ` · **Quota:** \`${quota}\` server(s)` : ''),
    ));
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(generated.map((g, i) => `\`${i + 1}.\` \`${g.code}\``).join('\n')));
    c.addTextDisplayComponents(views.text('-# Users can claim a code using `/redeem <code>`.'));

    return respond(source, {
        components: [c],
        flags: isInteraction(source) ? views.EPHEMERAL_V2 : views.V2,
        allowedMentions: { parse: [] },
    });
}

module.exports = {
    category: 'premium',
    aliases: ['pgen', 'gencode', 'premiumcode'],
    data: command('premiumgen', 'Generate redeemable Premium keys (Owner only)')
        .addStringOption((opt) => opt
            .setName('type')
            .setDescription('User key or Server key')
            .addChoices({ name: 'User Premium', value: 'user' }, { name: 'Server Premium', value: 'guild' })
            .setRequired(false))
        .addStringOption((opt) => opt.setName('duration').setDescription('Duration (e.g. 30d, 1m, 1y, permanent)').setRequired(false))
        .addIntegerOption((opt) => opt.setName('count').setDescription('How many keys to generate (1-10)').setMinValue(1).setMaxValue(10).setRequired(false))
        .addIntegerOption((opt) => opt.setName('quota').setDescription('Server slots per User key').setMinValue(1).setMaxValue(25).setRequired(false)),
    execute(interaction) {
        return runPremiumGen(interaction);
    },
    executePrefix(message, args) {
        return runPremiumGen(message, args);
    },
};
