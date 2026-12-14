const { MessageFlags } = require('discord.js');
const { resolveTargetUser, buildFunContainer } = require('../../utils/funHelper');

const BHAIS_LINES = [
  (target) => `🐃 **${target}** ne aaj official **Bhais** certificate jeet liya hai!`,
  (target) => `🐃 **Gayi Bhais Paani Mein!** Aur **${target}** uske peeche chhalang laga chuke hain!`,
  (target) => `🐃 **Akal badi ya bhais?** **${target}** ke case mein toh competition tight hai! 😂`,
  (target) => `🐃 **${target}** ke aage been bajana bilkul bekaar hai — full **Bhais Mode** ON! 🎶`,
  (target) => `🐃 **Breaking News:** **${target}** ko chai tapri ka **Chief Bhais Officer** bana diya gaya hai! ☕`,
];

module.exports = {
  name: 'bhais',
  aliases: ['buffalo'],
  category: 'Fun',
  description: 'Check someone\'s Bhais-o-Meter and drop a funny Desi roast!',
  usage: '[user]',
  example: 'bhais @user',
  cooldown: 3,
  args: false,
  userPerms: [],
  botPerms: [],
  owner: false,

  async execute(message, args, client) {
    const target = (await resolveTargetUser(message, args, client)) || message.author;
    const score = Math.floor(Math.random() * 101);
    const filled = Math.round(score / 10);
    const bar = '🟩'.repeat(filled) + '⬛'.repeat(10 - filled);
    const line = BHAIS_LINES[Math.floor(Math.random() * BHAIS_LINES.length)](target);

    const badge =
      score >= 85 ? 'Certified Maha-Bhais 👑🐃' :
      score >= 55 ? 'Full Tapri Bhais ☕🐃' :
      score >= 25 ? 'Part-Time Bhais 😂' :
      'Chhoti Bachhi / Safe Bach Gaye ✨';

    const container = buildFunContainer({
      header: '🐃 **Bhais-o-Meter**',
      body:
        `${line}\n\n` +
        `**Level:** \`${score}%\` — **${badge}**\n` +
        `${bar}`,
      footer: `Requested by ${message.author.displayName || message.author.username}`,
    });

    const allowedUsers = target.id !== message.author.id ? [message.author.id, target.id] : [message.author.id];

    return message.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { users: allowedUsers, repliedUser: false },
    });
  },
};
