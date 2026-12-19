const {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle
} = require('discord.js');

const DEFAULT_REASON = 'AFK ^_^';

module.exports = {
    name: 'afk',
    aliases: ['away'],
    category: 'Utility',
    description: 'Set a global or server-only AFK status.',
    args: false,
    usage: '[reason]',
    cooldown: 5,

    async execute(message, args, client) {
        const reason = args.join(' ').trim().slice(0, 400) || DEFAULT_REASON;
        const embed = new EmbedBuilder()
            .setColor('#5865F2')
            .setAuthor({ name: 'Auralis • AFK Status Setup', iconURL: client.user.displayAvatarURL() })
            .setTitle('Choose your AFK type:')
            .setDescription(
                '🌍 **Global AFK** — You\'ll be AFK across all servers.\n\n' +
                '🏠 **Server AFK** — You\'ll only be AFK in this server.\n\n' +
                `**Reason:** ${reason.replace(/([`*_~|])/g, '\\$1')}`
            )
            .setFooter({ text: `Requested by ${message.author.username}`, iconURL: message.author.displayAvatarURL() })
            .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`afk_global_${message.author.id}`).setLabel('🌍 Global AFK').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`afk_server_${message.author.id}`).setLabel('🏠 Server AFK').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId(`afk_cancel_${message.author.id}`).setLabel('Cancel').setStyle(ButtonStyle.Danger)
        );

        return message.reply({ embeds: [embed], components: [row] });
    },

    async componentsV2(interaction, client) {
        const parts = interaction.customId.split('_');
        const action = parts[1];
        const ownerId = parts.slice(2).join('_');

        if (action === 'missed') {
            if (interaction.user.id !== ownerId) {
                return interaction.reply({ content: 'These missed pings belong to someone else.', ephemeral: true });
            }
            const afkRow = client.db.afk.get(interaction.guildId, ownerId);
            // The AFK may already be cleared; the button carries its original scope.
            const scopeId = interaction.message.embeds?.[0]?.footer?.text?.match(/AFK_SCOPE:([^\s]+)/)?.[1]
                || afkRow?.guildId
                || interaction.guildId;
            const rows = client.db.afk.getMissedPings(scopeId, ownerId);
            if (!rows.length) {
                return interaction.reply({ content: 'No missed pings were recorded for this AFK session.', ephemeral: true });
            }
            const lines = rows.slice(0, 20).map((row, index) =>
                `**${index + 1}.** <@${row.mentionerId}> — **${row.count}** ping${row.count === 1 ? '' : 's'}`
            );
            const total = rows.reduce((sum, row) => sum + row.count, 0);
            await interaction.reply({
                content: `📨 **Missed Pings (${total})**\n${lines.join('\n')}`,
                allowedMentions: { users: [] },
                ephemeral: true
            });
            client.db.afk.clearMissedPings(scopeId, ownerId);
            return;
        }

        if (interaction.user.id !== ownerId) {
            return interaction.reply({ content: 'Only the person who started this AFK setup can use these buttons.', ephemeral: true });
        }

        if (action === 'cancel') {
            return interaction.update({ content: 'AFK setup cancelled.', embeds: [], components: [] });
        }

        const scopeId = action === 'global' ? 'GLOBAL' : interaction.guildId;
        if (!scopeId) {
            return interaction.reply({ content: 'Server AFK can only be selected inside a server.', ephemeral: true });
        }

        const original = interaction.message.embeds[0];
        const description = original?.description || '';
        const reasonMatch = description.match(/\*\*Reason:\*\* ([\s\S]*)$/);
        const reason = (reasonMatch?.[1] || DEFAULT_REASON).replace(/\\([`*_~|])/g, '$1').slice(0, 400);

        client.db.afk.set(scopeId, interaction.user.id, reason);

        const type = action === 'global' ? 'Global AFK' : 'Server AFK';
        const done = new EmbedBuilder()
            .setColor('#57F287')
            .setAuthor({ name: 'Auralis • AFK Enabled', iconURL: client.user.displayAvatarURL() })
            .setDescription(`🌙 **${interaction.user} is now ${type}.**\n\n**Reason:** ${reason}`)
            .setFooter({ text: 'Your AFK status will be removed when you send a message.' })
            .setTimestamp();

        return interaction.update({ embeds: [done], components: [] });
    }
};
