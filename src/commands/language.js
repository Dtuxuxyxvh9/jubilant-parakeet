'use strict';

const { PermissionFlagsBits } = require('discord.js');
const emojis = require('../emojis');
const { command } = require('./_shared');
const i18n = require('../core/i18n');
const { respond, say } = require('../handlers/guards');
const views = require('../ui/views');

function showLanguage(source, { t }) {
    return respond(source, views.languageView(t, {
        languages: i18n.list(),
        current: i18n.guildLanguage(source.guildId, source.guild?.preferredLocale),
    }));
}

module.exports = {
    category: 'settings',
    aliases: ['lang'],
    data: command('language', 'Change the bot language for this server')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

    execute(interaction, ctx) {
        return showLanguage(interaction, ctx);
    },

    executePrefix(message, _args, ctx) {
        if (!message.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
            return say(message, ctx.t('commands.language.permission_required_button'), { emoji: emojis.warn });
        }
        return showLanguage(message, ctx);
    },
};
