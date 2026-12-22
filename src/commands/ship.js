'use strict';

const emojis = require('../emojis');
const { escapeMarkdown, truncate } = require('../core/format');
const { resolveUser } = require('../features/resolve');
const { actorOf, isInteraction, respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

function computeShipScore(idA, idB) {
    const pair = [String(idA), String(idB)].sort().join(':');
    let hash = 0;
    for (let i = 0; i < pair.length; i++) {
        hash = (hash * 31 + pair.charCodeAt(i)) % 1000003;
    }
    return hash % 101;
}

function makeShipName(nameA, nameB) {
    const cleanA = String(nameA).replace(/[^a-zA-Z0-9]/g, '') || String(nameA);
    const cleanB = String(nameB).replace(/[^a-zA-Z0-9]/g, '') || String(nameB);
    const partA = cleanA.slice(0, Math.max(2, Math.ceil(cleanA.length / 2)));
    const partB = cleanB.slice(Math.floor(cleanB.length / 2));
    return `${partA}${partB}` || 'Soulmates';
}

function verdict(score) {
    if (score >= 90) return 'Soulmates! Wedding invites kab aa rahe hain?';
    if (score >= 70) return 'Perfect Match! Chemistry off the charts!';
    if (score >= 50) return 'Cute Vibes! Definitely something brewing here~';
    if (score >= 30) return 'Good Friends! Maybe stick to chai together.';
    return 'Friendzone Alert! Better luck next time!';
}

async function runShip(source, args = []) {
    const actor = actorOf(source);
    let user1 = actor;
    let user2 = null;

    if (isInteraction(source)) {
        user1 = source.options.getUser('user1') || actor;
        user2 = source.options.getUser('user2') || null;
    } else if (args.length >= 2) {
        user1 = (await resolveUser(source, [args[0]], 'user1', { allowSelf: false, allowReply: false })) || actor;
        user2 = await resolveUser(source, [args[1]], 'user2', { allowSelf: false, allowReply: false });
    } else if (args.length === 1) {
        user2 = await resolveUser(source, [args[0]], 'user2', { allowSelf: false, allowReply: false });
    } else {
        user2 = await resolveUser(source, [], 'user2', { allowSelf: false, allowReply: true });
    }

    if (!user2 && source.guild) {
        const pool = source.guild.members.cache.filter((m) => !m.user.bot && m.id !== user1.id);
        if (pool.size) user2 = pool.random().user;
    }
    if (!user2) user2 = source.client.user || actor;

    const score = computeShipScore(user1.id, user2.id);
    const filled = Math.round(score / 10);
    const fillIcon = emojis.like || '■';
    const emptyIcon = emojis.dot || '□';
    const meter = Array.from({ length: 10 }, (_, i) => (i < filled ? fillIcon : emptyIcon)).join(' ');
    const shipName = makeShipName(user1.displayName || user1.username, user2.displayName || user2.username);

    const c = views.container();
    c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.like, 'Love Ship Calculator')}`));
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(
        `<@${user1.id}> ${emojis.like || '+'} <@${user2.id}>\n`
        + `${views.withEmoji(emojis.wickarrow, `**Ship Name:** \`${escapeMarkdown(truncate(shipName, 40))}\``)}\n`
        + `${views.withEmoji(emojis.dot, `**Compatibility:** \`${score}%\``)}\n`
        + `${meter}\n\n`
        + `**Verdict:** ${verdict(score)}`,
    ));
    c.addTextDisplayComponents(views.text(`-# ${views.withEmoji(emojis.dot, `Requested by ${escapeMarkdown(actor.displayName || actor.username)}`)}`));

    return respond(source, {
        components: [c],
        flags: views.V2,
        allowedMentions: { users: [...new Set([actor.id, user1.id, user2.id])], repliedUser: false },
    });
}

module.exports = {
    category: 'fun',
    aliases: ['lovecalc', 'match'],
    data: command('ship', 'Calculate love compatibility between two users')
        .addUserOption((opt) => opt.setName('user1').setDescription('First user').setRequired(false))
        .addUserOption((opt) => opt.setName('user2').setDescription('Second user').setRequired(false)),
    execute(interaction) {
        return runShip(interaction);
    },
    executePrefix(message, args) {
        return runShip(message, args);
    },
};
