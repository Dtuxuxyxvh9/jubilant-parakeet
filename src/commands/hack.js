'use strict';

const emojis = require('../emojis');
const { escapeMarkdown, truncate } = require('../core/format');
const { resolveUser } = require('../features/resolve');
const { actorOf, isInteraction, respond } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function buildHackPayload(target, stageLines, done = false) {
    const title = done
        ? `### ${views.withEmoji(emojis.verified, `Hack Complete: ${escapeMarkdown(truncate(target.displayName || target.username, 50))}`)}`
        : `### ${views.withEmoji(emojis.load, `Hacking ${escapeMarkdown(truncate(target.displayName || target.username, 50))}...`)}`;
    const c = views.container();
    c.addTextDisplayComponents(views.text(title));
    c.addSeparatorComponents(views.separator());
    c.addTextDisplayComponents(views.text(stageLines.join('\n')));
    if (done) {
        c.addTextDisplayComponents(views.text('-# Disclaimer: 100% fake joke output — no real data is ever accessed.'));
    }
    return { components: [c], flags: views.V2, allowedMentions: { parse: [] } };
}

async function runHack(source, args = []) {
    const actor = actorOf(source);
    const target = await resolveUser(source, args, 'user', { allowSelf: true, allowReply: true });
    const name = escapeMarkdown(truncate(target.username || 'user', 32));

    const emails = [`${name.toLowerCase()}@gmail.com`, `${name.toLowerCase()}123@yahoo.com`, `real.${name.toLowerCase()}@proton.me`];
    const passwords = ['hunter2', 'ilovechai99', 'password1234', 'admin@2026', 'qwerty786'];
    const dms = ['"bro send notes pls"', '"online aa vc me"', '"kuch nahi bas timepass"', '"20rs gpay kar de"'];
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

    const steps = [
        `${views.withEmoji(emojis.dot, `Connecting to Discord mainframe for **${name}**...`)}`,
        `${views.withEmoji(emojis.dot, `Email located: \`${pick(emails)}\` · Password: \`${pick(passwords)}\``)}`,
        `${views.withEmoji(emojis.dot, `Fake IP Address: \`192.168.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}\``)}`,
        `${views.withEmoji(emojis.dot, `Last DM leaked: ${pick(dms)}`)}`,
        `${views.withEmoji(emojis.check, `Target **${name}** hacked by **${escapeMarkdown(actor.username)}**!`)}`,
    ];

    let msg;
    if (isInteraction(source)) {
        await source.reply(buildHackPayload(target, [steps[0]], false));
        msg = await source.fetchReply();
    } else {
        msg = await respond(source, buildHackPayload(target, [steps[0]], false));
    }

    for (let i = 2; i <= steps.length; i++) {
        await wait(900);
        const payload = buildHackPayload(target, steps.slice(0, i), i === steps.length);
        if (isInteraction(source)) await source.editReply(payload).catch(() => undefined);
        else await msg?.edit?.(payload).catch(() => undefined);
    }
    return null;
}

module.exports = {
    category: 'fun',
    aliases: ['fakehack'],
    data: command('hack', 'Run a harmless joke hack simulation on a user')
        .addUserOption((opt) => opt.setName('user').setDescription('User to prank hack').setRequired(false)),
    execute(interaction) {
        return runHack(interaction);
    },
    executePrefix(message, args) {
        return runHack(message, args);
    },
};
