const { MessageFlags } = require('discord.js');
const { resolveTargetUser, buildFunContainer } = require('../../utils/funHelper');

function computeShipScore(idA, idB) {
  const pair = [String(idA), String(idB)].sort().join(':');
  let hash = 0;
  for (let i = 0; i < pair.length; i++) {
    hash = (hash * 31 + pair.charCodeAt(i)) % 1000003;
  }
  return hash % 101;
}

function makeShipName(nameA, nameB) {
  const cleanA = nameA.replace(/[^a-zA-Z0-9]/g, '') || nameA;
  const cleanB = nameB.replace(/[^a-zA-Z0-9]/g, '') || nameB;
  const partA = cleanA.slice(0, Math.max(2, Math.ceil(cleanA.length / 2)));
  const partB = cleanB.slice(Math.floor(cleanB.length / 2));
  return `${partA}${partB}`;
}

function getVerdict(score) {
  if (score >= 90) return '💍 **Soulmates!** Wedding invites kab aa rahe hain?';
  if (score >= 70) return '💘 **Perfect Match!** Chemistry off the charts!';
  if (score >= 50) return '💕 **Cute Vibes!** Definitely something brewing here~';
  if (score >= 30) return '🤝 **Good Friends!** Maybe stick to chai together ☕';
  return '💔 **Friendzone Alert!** Better luck next janam 😅';
}

module.exports = {
  name: 'ship',
  aliases: ['lovecalc', 'match'],
  category: 'Fun',
  description: 'Calculate the love compatibility between two users!',
  usage: '[user1] [user2]',
  example: 'ship @user1 @user2',
  cooldown: 3,
  args: false,
  userPerms: [],
  botPerms: [],
  owner: false,

  async execute(message, args, client) {
    let user1 = message.author;
    let user2 = null;

    if (args.length >= 2) {
      user1 = (await resolveTargetUser(message, [args[0]], client)) || message.author;
      user2 = await resolveTargetUser(message, [args[1]], client);
    } else if (args.length === 1) {
      user2 = await resolveTargetUser(message, [args[0]], client);
    } else {
      user2 = await resolveTargetUser(message, [], client);
    }

    if (!user2 && message.guild) {
      const candidates = message.guild.members.cache.filter(
        (m) => !m.user.bot && m.id !== user1.id
      );
      if (candidates.size > 0) {
        user2 = candidates.random().user;
      }
    }

    if (!user2) {
      user2 = client.user;
    }

    const score = computeShipScore(user1.id, user2.id);
    const filled = Math.round(score / 10);
    const bar = '💖'.repeat(filled) + '🖤'.repeat(10 - filled);
    const shipName = makeShipName(user1.displayName || user1.username, user2.displayName || user2.username);

    const container = buildFunContainer({
      header: '💘 **Love Ship Calculator**',
      body:
        `${user1} ❤️ ${user2}\n` +
        `**Ship Name:** \`${shipName}\`\n\n` +
        `**Compatibility:** \`${score}%\`\n` +
        `${bar}\n\n` +
        `${getVerdict(score)}`,
      footer: `Requested by ${message.author.displayName || message.author.username}`,
    });

    const allowedUsers = Array.from(new Set([message.author.id, user1.id, user2.id]));

    return message.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { users: allowedUsers, repliedUser: false },
    });
  },
};
