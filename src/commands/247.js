'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const stores = require('../core/stores');
const { command } = require('./_shared');
const { checkVoice, panelChannel, say } = require('../handlers/guards');

async function toggle247(source, { t, manager }, action) {
    const check = checkVoice(source, manager, t, { requireQueue: false, join: true });
    if (check.error) return say(source, check.error, { emoji: check.emoji });

    const guildId = source.guild.id;
    const existing = stores.get247(guildId);
    const enable = action === 'enable' ? true : action === 'disable' ? false : !existing;

    if (enable) {
        const textChannel = panelChannel(source) || source.channel;
        await stores.set247(guildId, {
            textId: textChannel?.id || check.channel.id,
            voiceId: check.channel.id,
        });
        await manager.ensurePlayer(check.channel, textChannel).catch(() => undefined);
        return say(source, `24/7 mode **enabled** in <#${check.channel.id}>.`, { emoji: emojis.check });
    }

    await stores.delete247(guildId);
    return say(source, '24/7 mode **disabled**.', { emoji: emojis.info });
}

module.exports = {
    category: 'settings',
    aliases: ['24/7', 'alwayson'],
    data: command('247', 'Enable or disable 24/7 mode to stay in the voice channel')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addStringOption((option) => option
            .setName('action')
            .setDescription('Enable or disable 24/7 mode')
            .addChoices({ name: 'Enable', value: 'enable' }, { name: 'Disable', value: 'disable' })),

    execute(interaction, ctx) {
        return toggle247(interaction, ctx, interaction.options.getString('action') || undefined);
    },

    executePrefix(message, args, ctx) {
        if (!message.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
            return say(message, ctx.t('commands.language.permission_required_button'), { emoji: emojis.warn });
        }
        const raw = args[0]?.toLowerCase();
        const action = raw === 'enable' || raw === 'on' ? 'enable' : raw === 'disable' || raw === 'off' ? 'disable' : undefined;
        return toggle247(message, ctx, action);
    },
};
