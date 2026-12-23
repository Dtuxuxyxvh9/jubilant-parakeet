'use strict';

const { t, ids } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { ComponentType, MessageFlags } = require('discord.js');
const { PNG } = require('pngjs');
const config = require('../src/config');
const stores = require('../src/core/stores');
const { parseDuration } = require('../src/core/duration');
const { isOwner } = require('../src/core/permissions');
const { SnipeStore } = require('../src/features/snipe');
const { GiveawayManager } = require('../src/features/giveaways');
const { EFFECTS, createCanvas, renderEffectFromPng } = require('../src/features/image');
const { loadCommands, buildAliases } = require('../src/commands');
const { extractInvocation, onMessage } = require('../src/handlers/messages');
const { route } = require('../src/handlers/interactions');
const views = require('../src/ui/views');

function makeFakeClient() {
    const commands = loadCommands();
    const channelsCache = new Map();
    return {
        user: { id: ids.bot, username: 'Auralis' },
        commands,
        aliases: buildAliases(commands),
        commandIds: new Map(),
        guilds: {
            cache: new Map([[ids.guild, {
                id: ids.guild,
                name: 'Test Guild',
                memberCount: 5,
                ownerId: ids.user,
                channels: { fetch: async (id) => channelsCache.get(id) || null },
            }]]),
        },
        channels: { cache: channelsCache },
        users: { cache: new Map(), fetch: async (id) => ({ id, username: `user_${id}`, tag: `user_${id}#0001`, bot: false }) },
        music: { kazagumo: { players: new Map(), shoukaku: { nodes: new Map() } } },
        snipes: new SnipeStore(),
        ws: { ping: 25 },
        uptime: 120_000,
    };
}

function makeFakeMessage(client, { userId = ids.user, content = '', guildId = ids.guild, isAdmin = false } = {}) {
    const sent = [];
    const guild = {
        id: guildId,
        name: 'Test Guild',
        preferredLocale: 'en-US',
        members: { cache: new Map(), me: { voice: {} } },
        roles: { cache: new Map() },
        channels: { cache: new Map() },
    };
    const sentMessages = new Map();
    const channel = {
        id: ids.text,
        guildId,
        guild,
        isTextBased: () => true,
        messages: { fetch: async (id) => sentMessages.get(id) || null },
        send: async (payload) => {
            const msg = {
                id: `${Date.now()}${sent.length + 1}`,
                payload,
                edits: [],
                reactCalls: 0,
                edit: async (p) => msg.edits.push(p),
                react: async () => { msg.reactCalls += 1; },
                delete: async () => { sentMessages.delete(msg.id); },
            };
            sent.push(payload);
            sentMessages.set(msg.id, msg);
            return msg;
        },
    };
    return {
        client,
        guild,
        guildId,
        channel,
        channelId: ids.text,
        content,
        url: `https://discord.com/channels/${guildId}/${ids.text}/1`,
        author: { id: userId, username: 'Tester', displayName: 'Tester', bot: false, displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png' },
        member: { id: userId, permissions: { has: () => isAdmin }, voice: {} },
        mentions: { users: new Map(), repliedUser: null },
        sent,
        reply: async (payload) => {
            sent.push(payload);
            return { id: `r_${sent.length}`, payload, edit: async () => undefined, delete: async () => undefined };
        },
    };
}

test('parseDuration distinguishes giveaway minutes from access/premium months', () => {
    const gMin = parseDuration('10m', { allowPermanent: false, defaultUnitMonths: false });
    assert.equal(gMin.ok, true);
    assert.equal(gMin.ms, 10 * 60 * 1000);

    const accMonth = parseDuration('1m', { allowPermanent: true, defaultUnitMonths: true });
    assert.equal(accMonth.ok, true);
    assert.equal(accMonth.ms, 30 * 24 * 60 * 60 * 1000);

    const perm = parseDuration('perm', { allowPermanent: true });
    assert.deepEqual(perm, { ok: true, permanent: true, ms: null });
    assert.equal(parseDuration('perm', { allowPermanent: false }).ok, false);
    assert.equal(parseDuration('bad').ok, false);
});

test('nopaccess is strictly Bot-Owner only and enables prefixless commands only for granted users', async () => {
    stores.resetStores();
    const savedOwners = [...config.bot.ownerID];
    const ownerId = '111111111111111111';
    const strangerId = '999999999999999999';
    config.bot.ownerID = [ownerId];

    try {
        const client = makeFakeClient();
        assert.equal(isOwner(ownerId, client), true);
        assert.equal(isOwner(strangerId, client), false);

        // Non-owner cannot grant no-prefix
        const denyMsg = makeFakeMessage(client, { userId: strangerId, content: `.nop add <@${strangerId}>`, isAdmin: true });
        await onMessage(denyMsg);
        assert.equal(stores.hasNoPrefix(strangerId), false);
        assert.match(JSON.stringify(denyMsg.sent[0]), /Bot Owner/);

        // Normal user cannot invoke prefixless command
        assert.equal(extractInvocation(makeFakeMessage(client, { userId: strangerId, content: 'ping' }), client), null);

        // Owner grants 7d no-prefix
        const grantMsg = makeFakeMessage(client, { userId: ownerId, content: `.nop add <@${strangerId}> 7d` });
        await onMessage(grantMsg);
        assert.equal(stores.hasNoPrefix(strangerId), true);

        // User can now invoke prefixless command while normal chat is ignored
        const noPrefixInv = extractInvocation(makeFakeMessage(client, { userId: strangerId, content: 'ping' }), client);
        assert.equal(noPrefixInv?.command.data.name, 'ping');
        assert.equal(noPrefixInv?.usedNoPrefix, true);
        assert.equal(extractInvocation(makeFakeMessage(client, { userId: strangerId, content: 'hello everyone' }), client), null);

        // Blacklisted user is blocked from running commands (owners exempt)
        await stores.addBlacklist(strangerId, { reason: 'spam', addedBy: ownerId });
        const blockedMsg = makeFakeMessage(client, { userId: strangerId, content: 'ping' });
        await onMessage(blockedMsg);
        assert.match(JSON.stringify(blockedMsg.sent[0]), /blacklisted/);

        await stores.removeBlacklist(strangerId);
        await stores.clearNoPrefix();
        assert.equal(stores.hasNoPrefix(strangerId), false);
    } finally {
        config.bot.ownerID = savedOwners;
    }
});

test('premium codes, user server quota claims, and expiry cleanup work end-to-end', async () => {
    stores.resetStores();
    const userId = '222222222222222222';
    const g1 = '333333333333333331';
    const g2 = '333333333333333332';

    const code = await stores.createPremiumCode({ target: 'user', durationMs: 86_400_000, serverQuota: 1, createdBy: '111' });
    assert.ok(code.code.startsWith('AUR-'));

    const redeem1 = await stores.redeemPremiumCode(code.code, { userId });
    assert.equal(redeem1.ok, true);
    assert.equal(stores.isUserPremium(userId), true);

    const redeem2 = await stores.redeemPremiumCode(code.code, { userId });
    assert.equal(redeem2.ok, false);
    assert.equal(redeem2.reason, 'already_used');

    const c1 = await stores.claimGuildPremium(userId, g1);
    assert.equal(c1.ok, true);
    assert.equal(stores.isGuildPremium(g1), true);

    const c2 = await stores.claimGuildPremium(userId, g2);
    assert.equal(c2.ok, false);
    assert.equal(c2.reason, 'quota_full');

    const unc = await stores.unclaimGuildPremium(userId, g1);
    assert.equal(unc.ok, true);
    assert.equal(stores.isGuildPremium(g1), false);

    // Expiring a user plan removes their claimed server premium
    await stores.claimGuildPremium(userId, g2);
    await stores.setUserPremium(userId, { durationMs: -1000, extend: false });
    await stores.popExpiredPremium(Date.now() + 5000);
    assert.equal(stores.isUserPremium(userId), false);
    assert.equal(stores.isGuildPremium(g2), false);
});

test('relationships (marry, divorce, adopt, disown) and AFK tracking stay consistent', async () => {
    stores.resetStores();
    await stores.marryUsers('u1', 'u2');
    assert.equal(stores.getRelationship('u1').spouseId, 'u2');
    assert.equal(stores.getRelationship('u2').spouseId, 'u1');
    await stores.divorceUsers('u1');
    assert.equal(stores.getRelationship('u1').spouseId, null);
    assert.equal(stores.getRelationship('u2').spouseId, null);

    await stores.adoptUser('p1', 'c1');
    assert.deepEqual(stores.getRelationship('p1').children, ['c1']);
    assert.deepEqual(stores.getRelationship('c1').parents, ['p1']);
    await stores.disownUser('p1', 'c1');
    assert.deepEqual(stores.getRelationship('p1').children, []);

    const client = makeFakeClient();
    await stores.setAfk('GLOBAL', 'u1', 'Studying');
    assert.equal(stores.getAfk(ids.guild, 'u1')?.reason, 'Studying');
    const pingMsg = makeFakeMessage(client, { userId: 'u2', content: 'hey <@u1>' });
    pingMsg.mentions.users.set('u1', { id: 'u1', bot: false });
    await onMessage(pingMsg);
    assert.equal(stores.getAfk(ids.guild, 'u1')?.missed?.length, 1);
    assert.match(JSON.stringify(pingMsg.sent[0]), /currently AFK/);

    const backMsg = makeFakeMessage(client, { userId: 'u1', content: 'im back' });
    await onMessage(backMsg);
    assert.equal(stores.getAfk(ids.guild, 'u1'), null);
    assert.match(JSON.stringify(backMsg.sent[0]), /Welcome back/);
});

test('SnipeStore, GiveawayManager, and pure-JS PNG image filters work reliably', async () => {
    stores.resetStores();
    const snipes = new SnipeStore();
    snipes.record({
        partial: false,
        guild: { id: ids.guild },
        channelId: ids.text,
        author: { id: 'u1', username: 'alice', tag: 'alice#0', bot: false, displayAvatarURL: () => '' },
        content: 'oops',
        attachments: new Map(),
    });
    assert.equal(snipes.get(ids.text)?.content, 'oops');

    const client = makeFakeClient();
    const channel = makeFakeMessage(client).channel;
    client.channels.cache.set(channel.id, channel);
    const gm = new GiveawayManager(client);
    const { record, message } = await gm.create({
        channel,
        hostId: 'host1',
        prize: 'Nitro Classic',
        winnerCount: 1,
        durationMs: 60_000,
    });
    assert.ok(record.messageId);
    assert.equal(message.reactCalls, 0);
    assert.equal(gm.addReactionEntry, undefined);
    const initialJson = JSON.stringify(message.edits.at(-1).components[0].toJSON());
    assert.doesNotMatch(initialJson, /react with/i);
    assert.match(initialJson, /Click \*\*Enter Giveaway\*\* below to participate!/);
    assert.match(initialJson, new RegExp(`gwy:join:${record.messageId}`));

    const buttonReplies = [];
    await gm.handleJoinButton({
        customId: `gwy:join:${record.messageId}`,
        user: { id: 'entrant1' },
        member: { roles: { cache: new Map() } },
        message,
        isButton: () => true,
        reply: async (p) => { buttonReplies.push(p); },
    });
    assert.match(JSON.stringify(buttonReplies[0]), /You entered the giveaway!/);
    assert.match(JSON.stringify(message.edits.at(-1).components[0].toJSON()), /Enter Giveaway \(1\)/);

    const leave = await gm.addParticipant(record.messageId, 'entrant1');
    assert.equal(leave.joined, false);
    const join = await gm.addParticipant(record.messageId, 'entrant1');
    assert.equal(join.joined, true);
    await gm.pause(record.messageId);
    assert.equal(stores.getGiveaway(record.messageId).paused, true);
    await gm.resume(record.messageId);
    assert.equal(stores.getGiveaway(record.messageId).paused, false);
    const ended = await gm.end(record.messageId);
    assert.deepEqual(ended.winners, ['entrant1']);
    const reroll = await gm.reroll(record.messageId, 1);
    assert.deepEqual(reroll.winners, ['entrant1']);
    await gm.remove(record.messageId);
    assert.equal(stores.getGiveaway(record.messageId), null);

    // Every pure-JS PNG effect outputs a valid PNG buffer
    const sample = createCanvas(64, 64, [120, 80, 200, 255]);
    for (const effect of Object.keys(EFFECTS)) {
        const buf = renderEffectFromPng(sample, effect);
        const decoded = PNG.sync.read(buf);
        assert.ok(decoded.width >= 64 && decoded.height >= 64, effect);
    }
});

test('helpView renders overview, all categories, command detail card, and autocomplete within V2 limits', async () => {
    const client = makeFakeClient();
    const commands = [...client.commands.values()].map((cmd) => ({
        name: cmd.data.name,
        id: '123456789012345678',
        category: cmd.category,
        aliases: cmd.aliases || [],
        description: cmd.data.description,
    }));

    const checkV2 = (payload, label) => {
        assert.ok(payload.flags & MessageFlags.IsComponentsV2, label);
        const json = payload.components.map((c) => c.toJSON());
        let chars = 0;
        let count = 0;
        const idsFound = [];
        const walk = (n) => {
            count++;
            if (n.type === ComponentType.TextDisplay) chars += n.content.length;
            if (n.custom_id) idsFound.push(n.custom_id);
            (n.components || []).forEach(walk);
            if (n.accessory) walk(n.accessory);
        };
        json.forEach(walk);
        assert.ok(count <= 40, `${label}: too many components (${count})`);
        assert.ok(chars <= 4000, `${label}: exceeded 4000 chars (${chars})`);
        assert.equal(new Set(idsFound).size, idsFound.length, `${label}: duplicate custom ids`);
        assert.equal(/\p{Extended_Pictographic}/u.test(JSON.stringify(json)), false, `${label}: found standard unicode emoji`);
        for (const rootComp of json) assert.equal(rootComp.accent_color, undefined, `${label}: unexpected accent_color`);
    };

    const overview = views.helpView(t, {
        commands,
        prefix: '.',
        botName: 'Auralis',
        botAvatar: 'https://cdn.discordapp.com/embed/avatars/0.png',
        invite: 'https://discord.com/oauth2/authorize?client_id=123&scope=bot',
        stats: { servers: 4, active: 1, uptime: '5m', ping: 20 },
    });
    checkV2(overview, 'overview');
    assert.match(JSON.stringify(overview.components[0].toJSON()), /Command Center/);

    for (const cat of [...new Set(commands.map((c) => c.category)), 'all']) {
        checkV2(views.helpView(t, { commands, prefix: '.', category: cat, page: 0 }), `category:${cat}`);
    }

    const nopCmd = client.commands.get('nopaccess');
    const detail = views.commandDetailView(t, {
        command: { ...nopCmd.data.toJSON(), category: nopCmd.category, aliases: nopCmd.aliases },
        id: '123456789012345678',
        prefix: '.',
        botAvatar: 'https://cdn.discordapp.com/embed/avatars/0.png',
    });
    checkV2(detail, 'commandDetail');
    assert.match(JSON.stringify(detail.components[0].toJSON()), /nopaccess/);

    // Switching category via select menu works cleanly
    let updatedPayload = null;
    await route({
        inCachedGuild: () => true,
        client,
        guildId: ids.guild,
        guild: { id: ids.guild, preferredLocale: 'en-US' },
        user: { id: ids.user },
        customId: views.ID.helpCategory,
        values: ['premium'],
        isChatInputCommand: () => false,
        isAutocomplete: () => false,
        isModalSubmit: () => false,
        isButton: () => false,
        isStringSelectMenu: () => true,
        update: async (p) => { updatedPayload = p; },
    });
    assert.ok(updatedPayload);
    checkV2(updatedPayload, 'select:premium');
    assert.match(JSON.stringify(updatedPayload.components[0].toJSON()), /premiumgen/);
});

test('restrict and disable enforce per-channel and server-wide rules on prefix and slash commands', async () => {
    stores.resetStores();
    const client = makeFakeClient();
    const musicCh = '777777777777777771';
    const generalCh = '777777777777777772';

    const makeChanMsg = (channelId, content, isAdmin = false) => {
        const msg = makeFakeMessage(client, { userId: ids.user, content, isAdmin });
        msg.channel.id = channelId;
        msg.channelId = channelId;
        msg.guild.channels.cache.set(musicCh, { id: musicCh, name: 'music' });
        msg.guild.channels.cache.set(generalCh, { id: generalCh, name: 'general' });
        return msg;
    };

    // Restrict ping to musicCh (via alias `p` resolution test + direct)
    const restrictMsg = makeChanMsg(generalCh, `.restrict ping <#${musicCh}>`, true);
    await onMessage(restrictMsg);
    assert.deepEqual(stores.getCommandRules(ids.guild).restricted.ping, [musicCh]);

    // Blocked in generalCh on prefix
    const pingBlocked = makeChanMsg(generalCh, '.ping');
    await onMessage(pingBlocked);
    assert.match(JSON.stringify(pingBlocked.sent[0]), new RegExp(`can only be used in <#${musicCh}>`));

    // Blocked in generalCh on slash interaction too
    const slashReplies = [];
    await route({
        inCachedGuild: () => true,
        client,
        guildId: ids.guild,
        guild: { id: ids.guild, preferredLocale: 'en-US' },
        channel: { id: generalCh },
        channelId: generalCh,
        user: { id: ids.user },
        member: { id: ids.user, permissions: { has: () => false } },
        commandName: 'ping',
        isChatInputCommand: () => true,
        isAutocomplete: () => false,
        isModalSubmit: () => false,
        isButton: () => false,
        isStringSelectMenu: () => false,
        reply: async (p) => { slashReplies.push(p); },
    });
    assert.match(JSON.stringify(slashReplies[0]), new RegExp(`can only be used in <#${musicCh}>`));

    // Allowed in musicCh
    const pingAllowed = makeChanMsg(musicCh, '.ping');
    await onMessage(pingAllowed);
    assert.match(JSON.stringify(pingAllowed.sent[0]), /Pong! Latency Check/);

    // Disable ping in musicCh, then re-enable via `.enable`
    await onMessage(makeChanMsg(generalCh, `.disable ping <#${musicCh}>`, true));
    const pingDisabled = makeChanMsg(musicCh, '.ping');
    await onMessage(pingDisabled);
    assert.match(JSON.stringify(pingDisabled.sent[0]), new RegExp(`disabled in <#${musicCh}>`));

    await onMessage(makeChanMsg(generalCh, `.enable ping <#${musicCh}>`, true));
    assert.equal(stores.getCommandRules(ids.guild).disabled.ping, undefined);

    // Server-wide disable `.disable ping all` then re-enable `.enable ping`
    await onMessage(makeChanMsg(generalCh, '.disable ping all', true));
    const pingServerBlocked = makeChanMsg(musicCh, '.ping');
    await onMessage(pingServerBlocked);
    assert.match(JSON.stringify(pingServerBlocked.sent[0]), /disabled in this server/);

    await onMessage(makeChanMsg(generalCh, '.enable ping', true));
    assert.equal(stores.getCommandRules(ids.guild).disabled.ping, undefined);

    // Unrestrict removes restriction
    await onMessage(makeChanMsg(generalCh, '.unrestrict ping', true));
    assert.equal(stores.getCommandRules(ids.guild).restricted.ping, undefined);

    // Lockout protection: cannot disable `disable` or `restrict`
    const lockMsg = makeChanMsg(generalCh, '.disable restrict all', true);
    await onMessage(lockMsg);
    assert.match(JSON.stringify(lockMsg.sent[0]), /cannot be disabled/);
    assert.equal(stores.getCommandRules(ids.guild).disabled.restrict, undefined);
});

test('ship card disables pings via allowedMentions', async () => {
    const client = makeFakeClient();
    const msg = makeFakeMessage(client, { content: `.ship <@${ids.user}>` });
    await onMessage(msg);
    assert.equal(msg.sent.length, 1);
    assert.deepEqual(msg.sent[0].allowedMentions, { parse: [], repliedUser: false });
});

test('every Website button uses https://auralis.pntr.dev/', async () => {
    assert.equal(config.bot.website, 'https://auralis.pntr.dev/');

    const collectLinkButtons = (payload) => {
        const urls = [];
        const walk = (n) => {
            if (n.type === ComponentType.Button && n.url) urls.push({ label: n.label, url: n.url });
            (n.components || []).forEach(walk);
            if (n.accessory) walk(n.accessory);
        };
        payload.components.map((c) => c.toJSON()).forEach(walk);
        return urls;
    };

    const client = makeFakeClient();
    const botinfoMsg = makeFakeMessage(client, { content: '.botinfo' });
    await onMessage(botinfoMsg);
    const inviteMsg = makeFakeMessage(client, { content: '.invite' });
    await onMessage(inviteMsg);
    const helpMsg = makeFakeMessage(client, { content: '.help' });
    await onMessage(helpMsg);

    for (const [label, payload] of [['botinfo', botinfoMsg.sent[0]], ['invite', inviteMsg.sent[0]], ['help', helpMsg.sent[0]]]) {
        const webBtn = collectLinkButtons(payload).find((b) => b.label === 'Website');
        assert.ok(webBtn, `${label}: expected a Website button`);
        assert.equal(webBtn.url, 'https://auralis.pntr.dev/', `${label}: wrong Website URL`);
    }
});

test('configured owners include all three owner IDs', () => {
    const client = makeFakeClient();
    for (const id of ['1519086187334340636', '932539875272568843', '1530762097213050880']) {
        assert.ok(config.bot.ownerID.includes(id), `missing owner ID ${id}`);
        assert.equal(isOwner(id, client), true, `isOwner failed for ${id}`);
    }
});
