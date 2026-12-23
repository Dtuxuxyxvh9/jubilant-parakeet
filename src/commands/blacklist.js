'use strict';

const emojis = require('../emojis');
const stores = require('../core/stores');
const { formatTimestamp } = require('../core/duration');
const { isOwner, requireOwner } = require('../core/permissions');
const { escapeMarkdown, truncate } = require('../core/format');
const { sendPaginatedList } = require('../features/premium');
const { resolveUser } = require('../features/resolve');
const { actorOf, isInteraction, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

async function runBlacklist(source, args = [], { prefix } = {}) {
    const auth = requireOwner(source, source.client, 'Blacklist management');
    if (!auth.ok) return auth.reply();

    const actor = actorOf(source);
    let sub;
    let targetUser = null;
    let reason = 'No reason provided';

    if (isInteraction(source)) {
        sub = source.options.getSubcommand();
        targetUser = source.options.getUser('user');
        reason = source.options.getString('reason') || reason;
    } else {
        sub = args[0]?.toLowerCase();
        if (['add', 'a', 'remove', 'r', 'del', 'check'].includes(sub)) {
            targetUser = await resolveUser(source, args.slice(1, 2), 'user', { allowSelf: false, allowReply: true });
            reason = args.slice(2).join(' ').trim() || reason;
        }
    }

    if (!sub) {
        const p = prefix || '.';
        return say(
            source,
            `**Blacklist Usage (Owner Only)**\n\`${p}blacklist add @user [reason]\`\n\`${p}blacklist remove @user\`\n\`${p}blacklist list\`\n\`${p}blacklist check @user\``,
            { emoji: emojis.info },
        );
    }

    if (['add', 'a'].includes(sub)) {
        if (!targetUser) return say(source, 'Provide a valid user.', { emoji: emojis.warn });
        if (isOwner(targetUser.id, source.client)) return say(source, 'You cannot blacklist a Bot Owner.', { emoji: emojis.cross });
        await stores.addBlacklist(targetUser.id, { reason, addedBy: actor.id });
        return say(source, `Blacklisted <@${targetUser.id}>. Reason: **${escapeMarkdown(truncate(reason, 120))}**`, { emoji: emojis.catSecurity || emojis.check });
    }

    if (['remove', 'r', 'del'].includes(sub)) {
        if (!targetUser) return say(source, 'Provide a valid user.', { emoji: emojis.warn });
        const removed = await stores.removeBlacklist(targetUser.id);
        return removed
            ? say(source, `Removed <@${targetUser.id}> from the blacklist.`, { emoji: emojis.check })
            : say(source, `<@${targetUser.id}> is not blacklisted.`, { emoji: emojis.info });
    }

    if (sub === 'check') {
        if (!targetUser) return say(source, 'Provide a valid user.', { emoji: emojis.warn });
        const entry = stores.getBlacklist(targetUser.id);
        if (!entry) return say(source, `<@${targetUser.id}> is not blacklisted.`, { emoji: emojis.info });
        return say(
            source,
            `<@${targetUser.id}> is blacklisted (${formatTimestamp(entry.addedAt, 'R')}) — **${escapeMarkdown(entry.reason)}**`,
            { emoji: emojis.warn },
        );
    }

    if (['list', 'show'].includes(sub)) {
        return sendPaginatedList(source, {
            items: stores.getAllBlacklist(),
            pageSize: 8,
            emptyText: 'No users are currently blacklisted.',
            renderPage: (slice, page, totalPages, total) => {
                const lines = slice.map((e, i) => `\`${page * 8 + i + 1}.\` <@${e.userId}> (\`${e.userId}\`) — ${escapeMarkdown(truncate(e.reason, 60))}`);
                const c = views.container();
                c.addTextDisplayComponents(views.text(`### ${views.withEmoji(emojis.catSecurity, `Blacklisted Users [${total}]`)}`));
                c.addSeparatorComponents(views.separator());
                c.addTextDisplayComponents(views.text(lines.join('\n')));
                c.addTextDisplayComponents(views.text(`-# Page ${page + 1}/${totalPages}`));
                return c;
            },
        });
    }

    return say(source, `Unknown action \`${sub}\`.`, { emoji: emojis.warn });
}

module.exports = {
    category: 'owner',
    aliases: ['bl'],
    data: command('blacklist', 'Block or unblock users from using the bot (Owner only)')
        .addSubcommand((sub) => sub
            .setName('add')
            .setDescription('Blacklist a user')
            .addUserOption((opt) => opt.setName('user').setDescription('User to blacklist').setRequired(true))
            .addStringOption((opt) => opt.setName('reason').setDescription('Reason').setMaxLength(300).setRequired(false)))
        .addSubcommand((sub) => sub
            .setName('remove')
            .setDescription('Unblacklist a user')
            .addUserOption((opt) => opt.setName('user').setDescription('User to unblacklist').setRequired(true)))
        .addSubcommand((sub) => sub
            .setName('check')
            .setDescription('Check if a user is blacklisted')
            .addUserOption((opt) => opt.setName('user').setDescription('User to check').setRequired(true)))
        .addSubcommand((sub) => sub
            .setName('list')
            .setDescription('List all blacklisted users')),
    execute(interaction, ctx) {
        return runBlacklist(interaction, [], ctx);
    },
    executePrefix(message, args, ctx) {
        return runBlacklist(message, args, ctx);
    },
};
