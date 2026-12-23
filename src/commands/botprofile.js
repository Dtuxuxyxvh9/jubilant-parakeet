'use strict';

const {
    ActionRowBuilder,
    ActivityType,
    ButtonStyle,
    ComponentType,
    ModalBuilder,
    PermissionFlagsBits,
    Routes,
    TextInputBuilder,
    TextInputStyle,
} = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const stores = require('../core/stores');
const { isOwner } = require('../core/permissions');
const { safeUrl, truncate } = require('../core/format');
const { actorOf, isInteraction, respond, say } = require('../handlers/guards');
const views = require('../ui/views');
const { command } = require('./_shared');

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ACTIVITY_MAP = {
    playing: ActivityType.Playing,
    listening: ActivityType.Listening,
    watching: ActivityType.Watching,
    competing: ActivityType.Competing,
};

async function fetchImageDataUri(url) {
    const clean = safeUrl(url);
    if (!clean) throw new Error('Image URL must start with http:// or https://');
    const res = await fetch(clean, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} downloading image`);
    const type = String(res.headers.get('content-type') || 'image/png').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) throw new Error(`URL did not return an image (${type})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE_BYTES) throw new Error('Image must be 8 MB or smaller');
    return `data:${type};base64,${buf.toString('base64')}`;
}

async function fetchImageBuffer(url) {
    const clean = safeUrl(url);
    if (!clean) throw new Error('Image URL must start with http:// or https://');
    const res = await fetch(clean, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} downloading image`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE_BYTES) throw new Error('Image must be 8 MB or smaller');
    return buf;
}

function checkServerProfileAccess(guild, member, user, client) {
    if (isOwner(user.id, client)) return { ok: true };
    if (!member?.permissions?.has(PermissionFlagsBits.Administrator)) {
        return { ok: false, message: 'You need **Administrator** permission to customize the server bot profile.' };
    }
    if (!stores.isGuildPremium(guild.id)) {
        const support = config.bot.supportServer ? ` Join our [Support Server](${config.bot.supportServer}) for Premium.` : '';
        return {
            ok: false,
            message: `Customizing the bot\'s server profile requires **Server Premium** on this server (\`${guild.id}\`).${support}`,
        };
    }
    return { ok: true };
}

async function applyServerProfilePatch(guild, client, { nickname, avatarUrl, bannerUrl, bio }) {
    const results = [];
    if (nickname !== undefined && nickname !== null && nickname.trim() !== '') {
        await guild.members.me.setNickname(nickname.trim().slice(0, 32));
        results.push(`Nickname set to \`${nickname.trim().slice(0, 32)}\``);
    }

    const patchBody = {};
    if (avatarUrl) {
        patchBody.avatar = await fetchImageDataUri(avatarUrl);
        results.push('Server avatar updated');
    }
    if (bannerUrl) {
        patchBody.banner = await fetchImageDataUri(bannerUrl);
        results.push('Server banner updated');
    }
    if (bio !== undefined && bio !== null && bio.trim() !== '') {
        patchBody.bio = bio.trim().slice(0, 190);
        results.push('Server bio updated');
    }

    if (Object.keys(patchBody).length) {
        await client.rest.patch(Routes.guildMember(guild.id, '@me'), { body: patchBody });
    }
    return results;
}

async function resetServerProfile(guild, client) {
    await guild.members.me.setNickname(null).catch(() => undefined);
    await client.rest.patch(Routes.guildMember(guild.id, '@me'), {
        body: { avatar: null, banner: null, bio: null },
    });
}

async function runGlobalProfile(source) {
    const actor = actorOf(source);
    if (!isOwner(actor.id, source.client)) {
        return say(source, 'Only the **Bot Owner** can change the bot\'s global profile.', { emoji: emojis.cross });
    }

    if (isInteraction(source) && !source.deferred && !source.replied) await source.deferReply({ flags: views.EPHEMERAL_V2 });

    const avatarAttach = source.options?.getAttachment?.('avatar_file');
    const bannerAttach = source.options?.getAttachment?.('banner_file');
    const avatarUrl = avatarAttach?.url || source.options?.getString?.('avatar_url');
    const bannerUrl = bannerAttach?.url || source.options?.getString?.('banner_url');
    const username = source.options?.getString?.('username');
    const status = source.options?.getString?.('status');
    const activityType = source.options?.getString?.('activity_type') || 'listening';
    const activityText = source.options?.getString?.('activity_text');

    if (!avatarUrl && !bannerUrl && !username && !status && !activityText) {
        return say(source, 'Provide at least one global profile field to update (`avatar`, `banner`, `username`, `status`, or `activity_text`).', { emoji: emojis.info });
    }

    const changes = [];
    try {
        if (avatarUrl) {
            await source.client.user.setAvatar(await fetchImageBuffer(avatarUrl));
            changes.push('Global avatar updated');
        }
        if (bannerUrl && typeof source.client.user.setBanner === 'function') {
            await source.client.user.setBanner(await fetchImageBuffer(bannerUrl));
            changes.push('Global banner updated');
        }
        if (username) {
            await source.client.user.setUsername(truncate(username.trim(), 32));
            changes.push(`Global username updated to \`${username.trim()}\``);
        }
        if (status || activityText) {
            source.client.user.setPresence({
                ...(status ? { status } : {}),
                ...(activityText ? { activities: [{ name: truncate(activityText, 128), type: ACTIVITY_MAP[activityType] ?? ActivityType.Listening }] } : {}),
            });
            changes.push('Presence / activity updated');
        }
    } catch (error) {
        return say(source, `Failed updating global profile: ${error.message}`, { emoji: emojis.cross });
    }

    return say(source, changes.join('\n'), { emoji: emojis.check });
}

async function runBotProfile(source, args = []) {
    const actor = actorOf(source);
    const sub = isInteraction(source) ? source.options.getSubcommand() : (args[0]?.toLowerCase() === 'global' ? 'global' : 'server');

    if (sub === 'global') return runGlobalProfile(source);

    const access = checkServerProfileAccess(source.guild, source.member, actor, source.client);
    if (!access.ok) return say(source, access.message, { emoji: emojis.warn });

    if (isInteraction(source)) {
        const nickname = source.options.getString('nickname');
        const bio = source.options.getString('bio');
        const avatarUrl = source.options.getAttachment('avatar_file')?.url || source.options.getString('avatar_url');
        const bannerUrl = source.options.getAttachment('banner_file')?.url || source.options.getString('banner_url');
        const reset = source.options.getBoolean('reset');

        if (reset) {
            await source.deferReply({ flags: views.EPHEMERAL_V2 });
            try {
                await resetServerProfile(source.guild, source.client);
                return say(source, 'Reset this server\'s bot avatar, banner, bio, and nickname to default.', { emoji: emojis.check });
            } catch (error) {
                return say(source, `Could not reset server profile: ${error.message}`, { emoji: emojis.cross });
            }
        }

        if (nickname || bio || avatarUrl || bannerUrl) {
            await source.deferReply({ flags: views.EPHEMERAL_V2 });
            try {
                const updated = await applyServerProfilePatch(source.guild, source.client, { nickname, avatarUrl, bannerUrl, bio });
                return say(source, updated.join('\n') || 'Server bot profile updated.', { emoji: emojis.check });
            } catch (error) {
                return say(source, `Could not update server profile: ${error.message}`, { emoji: emojis.cross });
            }
        }
    } else if (args[0]?.toLowerCase() === 'reset') {
        try {
            await resetServerProfile(source.guild, source.client);
            return say(source, 'Reset this server\'s bot profile to default.', { emoji: emojis.check });
        } catch (error) {
            return say(source, `Could not reset server profile: ${error.message}`, { emoji: emojis.cross });
        }
    }

    // Interactive Server Bot Profile panel
    const suffix = `${actor.id}_${Date.now()}`;
    const c = views.container();
    c.addTextDisplayComponents(views.text(
        `### ${views.withEmoji(emojis.premiumBranding || emojis.developer, 'Bot Profile Customization')}\n`
        + 'Customize this bot\'s **Server Nickname, Avatar, Banner, and Bio** inside this server.\n'
        + '-# Bot Owners can also run `/botprofile global` for global avatar, banner, and status.',
    ));
    c.addActionRowComponents(views.row(
        views.button(`bp_open_${suffix}`, 'Customize Server Profile', ButtonStyle.Primary, emojis.edit || emojis.developer),
        views.button(`bp_reset_${suffix}`, 'Reset to Default', ButtonStyle.Danger, emojis.del || emojis.cross),
    ));

    const msg = isInteraction(source)
        ? await source.reply({ components: [c], flags: views.EPHEMERAL_V2, withResponse: true }).then((r) => r.resource?.message || source.fetchReply())
        : await respond(source, { components: [c], flags: views.V2, allowedMentions: { parse: [] } });

    if (!msg?.createMessageComponentCollector) return null;

    const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 120_000 });
    collector.on('collect', async (btn) => {
        if (btn.user.id !== actor.id) return say(btn, 'Only the command user can use these controls.', { emoji: emojis.warn });
        if (btn.customId === `bp_reset_${suffix}`) {
            try {
                await resetServerProfile(source.guild, source.client);
                collector.stop('reset');
                return btn.update({ ...views.notice('Reset server bot profile to default.', { emoji: emojis.check }), flags: views.V2 });
            } catch (error) {
                return say(btn, `Reset failed: ${error.message}`, { emoji: emojis.cross });
            }
        }
        if (btn.customId === `bp_open_${suffix}`) {
            const modalId = `bp_modal_${suffix}`;
            const modal = new ModalBuilder().setCustomId(modalId).setTitle('Customize Server Bot Profile');
            modal.addComponents(
                new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('bp_nick').setLabel('Nickname (leave blank to keep)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(32)),
                new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('bp_avatar').setLabel('Avatar Image URL (optional)').setStyle(TextInputStyle.Short).setRequired(false)),
                new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('bp_banner').setLabel('Banner Image URL (optional)').setStyle(TextInputStyle.Short).setRequired(false)),
                new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('bp_bio').setLabel('Server Bio (optional, max 190 chars)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(190)),
            );
            await btn.showModal(modal);
            try {
                const sub = await btn.awaitModalSubmit({ time: 180_000, filter: (i) => i.customId === modalId && i.user.id === actor.id });
                const nickname = sub.fields.getTextInputValue('bp_nick').trim();
                const avatarUrl = sub.fields.getTextInputValue('bp_avatar').trim();
                const bannerUrl = sub.fields.getTextInputValue('bp_banner').trim();
                const bio = sub.fields.getTextInputValue('bp_bio').trim();
                if (!nickname && !avatarUrl && !bannerUrl && !bio) {
                    return say(sub, 'No fields provided.', { emoji: emojis.info });
                }
                await sub.deferReply({ flags: views.EPHEMERAL_V2 });
                const updated = await applyServerProfilePatch(source.guild, source.client, { nickname, avatarUrl, bannerUrl, bio });
                collector.stop('updated');
                return sub.editReply(views.notice(updated.join('\n'), { emoji: emojis.check }));
            } catch (error) {
                if (error?.code !== 'InteractionCollectorError') {
                    // Best effort feedback handled in modal error
                }
            }
        }
        return null;
    });
    return null;
}

module.exports = {
    category: 'settings',
    aliases: ['branding', 'setprofile', 'customize', 'setavatar', 'setbanner'],
    data: command('botprofile', 'Customize the bot\'s server profile or global profile')
        .addSubcommand((sub) => sub
            .setName('server')
            .setDescription('Customize bot avatar, banner, bio, or nickname in this server (Premium/Owner)')
            .addStringOption((opt) => opt.setName('nickname').setDescription('New server nickname').setMaxLength(32).setRequired(false))
            .addStringOption((opt) => opt.setName('bio').setDescription('New server bio').setMaxLength(190).setRequired(false))
            .addStringOption((opt) => opt.setName('avatar_url').setDescription('Server avatar image URL').setRequired(false))
            .addAttachmentOption((opt) => opt.setName('avatar_file').setDescription('Server avatar upload').setRequired(false))
            .addStringOption((opt) => opt.setName('banner_url').setDescription('Server banner image URL').setRequired(false))
            .addAttachmentOption((opt) => opt.setName('banner_file').setDescription('Server banner upload').setRequired(false))
            .addBooleanOption((opt) => opt.setName('reset').setDescription('Reset server profile back to default').setRequired(false)))
        .addSubcommand((sub) => sub
            .setName('global')
            .setDescription('Change the bot\'s global profile or status (Bot Owner only)')
            .addStringOption((opt) => opt.setName('avatar_url').setDescription('Global avatar image URL').setRequired(false))
            .addAttachmentOption((opt) => opt.setName('avatar_file').setDescription('Global avatar image upload').setRequired(false))
            .addStringOption((opt) => opt.setName('banner_url').setDescription('Global banner image URL').setRequired(false))
            .addAttachmentOption((opt) => opt.setName('banner_file').setDescription('Global banner image upload').setRequired(false))
            .addStringOption((opt) => opt.setName('username').setDescription('Global bot username').setMaxLength(32).setRequired(false))
            .addStringOption((opt) => opt
                .setName('status')
                .setDescription('Bot online status')
                .addChoices(
                    { name: 'Online', value: 'online' },
                    { name: 'Idle', value: 'idle' },
                    { name: 'Do Not Disturb', value: 'dnd' },
                    { name: 'Invisible', value: 'invisible' },
                )
                .setRequired(false))
            .addStringOption((opt) => opt
                .setName('activity_type')
                .setDescription('Activity type')
                .addChoices(
                    { name: 'Listening', value: 'listening' },
                    { name: 'Playing', value: 'playing' },
                    { name: 'Watching', value: 'watching' },
                    { name: 'Competing', value: 'competing' },
                )
                .setRequired(false))
            .addStringOption((opt) => opt.setName('activity_text').setDescription('Status activity text').setMaxLength(128).setRequired(false))),
    execute(interaction) {
        return runBotProfile(interaction);
    },
    executePrefix(message, args) {
        return runBotProfile(message, args);
    },
};
