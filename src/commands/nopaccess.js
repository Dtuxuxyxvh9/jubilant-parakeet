'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatExpiry } = require('../core/duration');
const { requireOwner } = require('../core/permissions');
const { DURATION_HELP, parseAccessDuration, sendPaginatedList } = require('../features/premium');
const { resolveUser } = require('../features/resolve');
const { actorOf, isInteraction, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function handleAdd(source, target, durationRaw) {
    if (!target) return say(source, 'Provide a valid user (`@user` or user ID).', { emoji: emojis.warn });
    if (target.bot) return say(source, 'Bots cannot use commands or hold No-Prefix access.', { emoji: emojis.warn });

    const parsed = parseAccessDuration(durationRaw, { defaultPermanent: true });
    if (!parsed.ok) return say(source, `Invalid duration format. ${DURATION_HELP}`, { emoji: emojis.warn });

    const actor = actorOf(source);
    const { record, extended } = await stores.setNoPrefix(target.id, {
        addedBy: actor.id,
        durationMs: parsed.ms,
        extend: true,
    });

    const verb = extended ? (record.expiresAt ? 'Extended' : 'Updated') : 'Granted';
    return say(
        source,
        `${verb} global **No-Prefix Access** for <@${target.id}> — ${formatExpiry(record.expiresAt)}.`,
        { emoji: emojis.check },
    );
}

async function handleRemove(source, target) {
    if (!target) return say(source, 'Provide a valid user (or `remove all` to clear everyone).', { emoji: emojis.warn });
    const removed = await stores.deleteNoPrefix(target.id);
    return removed
        ? say(source, `Removed <@${target.id}> from global No-Prefix Access.`, { emoji: emojis.remove || emojis.check })
        : say(source, `<@${target.id}> does not have active No-Prefix Access.`, { emoji: emojis.info });
}

async function handleClear(source) {
    const count = await stores.clearNoPrefix();
    return say(source, `Cleared No-Prefix Access from \`${count}\` user${count === 1 ? '' : 's'}.`, { emoji: emojis.check });
}

async function handleStatus(source, target) {
    if (!target) return say(source, 'Provide a valid user to check.', { emoji: emojis.warn });
    const record = stores.getNoPrefix(target.id);
    if (!record) return say(source, `<@${target.id}> does not have No-Prefix Access.`, { emoji: emojis.info });
    return say(
        source,
        `<@${target.id}> has active global **No-Prefix Access** — ${formatExpiry(record.expiresAt)}.`,
        { emoji: emojis.check },
    );
}

async function handleList(source) {
    const entries = stores.getAllNoPrefix();
    return sendPaginatedList(source, {
        items: entries,
        pageSize: 7,
        emptyText: 'No users currently have No-Prefix Access.',
        renderPage: (slice, page, totalPages, total) => {
            const lines = slice.map((entry, idx) => {
                const n = page * 7 + idx + 1;
                return `\`${n}.\` <@${entry.userId}> (\`${entry.userId}\`) · ${formatExpiry(entry.expiresAt)}`;
            });
            const c = views.container();
            c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.helpPrefix || emojis.owner, `No-Prefix Users [${total}]`)}`));
            c.addSeparatorComponents(views.separator());
            c.addTextDisplayComponents(views.text(lines.join('\n')));
            c.addTextDisplayComponents(views.text(`-# Page ${page + 1}/${totalPages}`));
            return c;
        },
    });
}

async function runNoPrefix(source, args = [], { prefix } = {}) {
    // Strictly Bot Owner only for granting, revoking, clearing, listing, and checking!
    const auth = requireOwner(source, source.client, 'No-Prefix Access management');
    if (!auth.ok) return auth.reply();

    if (isInteraction(source)) {
        const sub = source.options.getSubcommand();
        if (sub === 'add') return handleAdd(source, source.options.getUser('user', true), source.options.getString('duration'));
        if (sub === 'remove') return handleRemove(source, source.options.getUser('user', true));
        if (sub === 'clear') return handleClear(source);
        if (sub === 'status') return handleStatus(source, source.options.getUser('user', true));
        return handleList(source);
    }

    const opt = args[0]?.toLowerCase();
    if (!opt) {
        const p = prefix || '.';
        return say(
            source,
            `**No-Prefix Access Usage (Owner Only)**\n`
            + `\`${p}nop add @user [duration]\` — Grant/extend no-prefix access\n`
            + `\`${p}nop remove @user\` — Remove user\n`
            + `\`${p}nop remove all\` / \`${p}nop clear\` — Remove everyone\n`
            + `\`${p}nop list\` — List all active users\n`
            + `\`${p}nop status @user\` — Check user status\n`
            + `-# ${DURATION_HELP}`,
            { emoji: emojis.info },
        );
    }

    if (['add', 'a', '+', 'give'].includes(opt)) {
        const user = await resolveUser(source, args.slice(1, 2), 'user', { allowSelf: false, allowReply: true });
        return handleAdd(source, user, args[2]);
    }
    if (['remove', 'r', '-', 'del'].includes(opt)) {
        if (args[1]?.toLowerCase() === 'all') return handleClear(source);
        const user = await resolveUser(source, args.slice(1, 2), 'user', { allowSelf: false, allowReply: true });
        return handleRemove(source, user);
    }
    if (['clear', 'reset'].includes(opt)) return handleClear(source);
    if (['list', 'show'].includes(opt)) return handleList(source);
    if (['status', 's', 'check'].includes(opt)) {
        const user = await resolveUser(source, args.slice(1, 2), 'user', { allowSelf: false, allowReply: true });
        return handleStatus(source, user);
    }

    return say(source, `Unknown action \`${opt}\`. Run \`${prefix || '.'}nop\` for usage.`, { emoji: emojis.warn });
}

module.exports = {
    category: 'owner',
    aliases: ['nop', 'noprefix', 'nopperms'],
    data: command('nopaccess', 'Manage global No-Prefix Access (Bot Owner only)')
        .addSubcommand((sub) => sub
            .setName('add')
            .setDescription('Grant or extend global no-prefix access')
            .addUserOption((opt) => opt.setName('user').setDescription('Target user').setRequired(true))
            .addStringOption((opt) => opt.setName('duration').setDescription('Duration (24h, 7d, 1m, 1y, permanent)').setRequired(false)))
        .addSubcommand((sub) => sub
            .setName('remove')
            .setDescription('Remove a user from global no-prefix access')
            .addUserOption((opt) => opt.setName('user').setDescription('Target user').setRequired(true)))
        .addSubcommand((sub) => sub
            .setName('clear')
            .setDescription('Remove all users from global no-prefix access'))
        .addSubcommand((sub) => sub
            .setName('list')
            .setDescription('List users with active no-prefix access'))
        .addSubcommand((sub) => sub
            .setName('status')
            .setDescription('Check a user\'s no-prefix status')
            .addUserOption((opt) => opt.setName('user').setDescription('Target user').setRequired(true))),
    execute(interaction, ctx) {
        return runNoPrefix(interaction, [], ctx);
    },
    executePrefix(message, args, ctx) {
        return runNoPrefix(message, args, ctx);
    },
};
