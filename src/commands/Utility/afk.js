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

        client.db.afk.set(interaction.user.id, scopeId, reason);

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
