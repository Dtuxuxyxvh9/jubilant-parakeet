const { MessageFlags } = require('discord.js');
const { buildFunContainer } = require('../../utils/funHelper');

const activeGames = new Map();

module.exports = {
  name: 'guess',
  aliases: ['guessnumber', 'numguess'],
  category: 'Fun',
  description: 'Play a quick guess-the-number game (1 to 100)!',
  usage: '[number 1-100]',
  example: 'guess',
  cooldown: 3,
  args: false,
  userPerms: [],
  botPerms: [],
  owner: false,

  async execute(message, args, client) {
    const gameKey = `${message.channel.id}:${message.author.id}`;

    if (activeGames.has(gameKey)) {
      const container = buildFunContainer({
        header: `${client.emoji.warn} **Game Already Active**`,
        body: 'You already have an active **Guess the Number** game in this channel! Type a number (`1-100`) or `cancel` to quit.',
      });
      return message.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { repliedUser: false },
      });
    }

    const secret = Math.floor(Math.random() * 100) + 1;
    const maxAttempts = 7;

    if (args[0]) {
      const quickGuess = Number(args[0]);
      if (!Number.isInteger(quickGuess) || quickGuess < 1 || quickGuess > 100) {
        const invalidContainer = buildFunContainer({
          header: `${client.emoji.cross} **Invalid Number**`,
          body: 'Please enter a whole number between **1** and **100** (or run `.guess` with no number to start an interactive game).',
        });
        return message.reply({
          components: [invalidContainer],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { repliedUser: false },
        });
      }

      if (quickGuess === secret) {
        const winContainer = buildFunContainer({
          header: '🎯 **Bullseye! You Guessed It!**',
          body: `Incredible luck, ${message.author}! My number was indeed **${secret}**! 🏆`,
          footer: `Requested by ${message.author.displayName || message.author.username}`,
        });
        return message.reply({
          components: [winContainer],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { users: [message.author.id], repliedUser: false },
        });
      }
    }

    activeGames.set(gameKey, true);

    let attemptsUsed = args[0] ? 1 : 0;
    const firstHint = args[0]
      ? (Number(args[0]) > secret
          ? `Your first guess (**${args[0]}**) is **too high!** 📉\n`
          : `Your first guess (**${args[0]}**) is **too low!** 📈\n`)
      : '';

    const startContainer = buildFunContainer({
      header: '🎲 **Guess The Number (1 - 100)**',
      body:
        `${firstHint}` +
        `I'm thinking of a secret number between **1** and **100**.\n` +
        `Reply in this channel with your guess! You have **${maxAttempts - attemptsUsed}** tries and **60s**.\n` +
        `-# Type \`cancel\` anytime to end the game.`,
      footer: `Player: ${message.author.displayName || message.author.username}`,
    });

    await message.reply({
      components: [startContainer],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { repliedUser: false },
    });

    const collector = message.channel.createMessageCollector({
      filter: (m) => m.author.id === message.author.id && !m.author.bot,
      time: 60_000,
    });

    collector.on('collect', async (m) => {
      const content = m.content.trim().toLowerCase();

      if (content === 'cancel' || content === 'stop' || content === 'quit') {
        collector.stop('cancelled');
        const cancelContainer = buildFunContainer({
          header: '🛑 **Game Cancelled**',
          body: `Game ended! The secret number was **${secret}**.`,
        });
        await m.reply({
          components: [cancelContainer],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { repliedUser: false },
        }).catch(() => null);
        return;
      }

      if (!/^\d+$/.test(content)) return;

      const guess = Number(content);
      if (guess < 1 || guess > 100) {
        const rangeContainer = buildFunContainer({
          header: `${client.emoji.warn} **Out of Range**`,
          body: 'Pick a number between **1** and **100**!',
        });
        await m.reply({
          components: [rangeContainer],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { repliedUser: false },
        }).catch(() => null);
        return;
      }

      attemptsUsed++;
      const remaining = maxAttempts - attemptsUsed;

      if (guess === secret) {
        collector.stop('won');
        const winContainer = buildFunContainer({
          header: '🎉 **You Won!**',
          body: `Spot on, ${m.author}! The number was **${secret}** — solved in **${attemptsUsed}/${maxAttempts}** tries! 🏆`,
        });
        await m.reply({
          components: [winContainer],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { users: [m.author.id], repliedUser: false },
        }).catch(() => null);
        return;
      }

      if (remaining <= 0) {
        collector.stop('lost');
        const loseContainer = buildFunContainer({
          header: '💥 **Out of Tries!**',
          body: `Better luck next time, ${m.author}! The secret number was **${secret}**.`,
        });
        await m.reply({
          components: [loseContainer],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { users: [m.author.id], repliedUser: false },
        }).catch(() => null);
        return;
      }

      const hint = guess > secret ? 'Too high! Try lower 📉' : 'Too low! Try higher 📈';
      const hintContainer = buildFunContainer({
        header: `🎯 **${hint}**`,
        body: `Guess: **${guess}** • Attempts left: **${remaining}**`,
      });
      await m.reply({
        components: [hintContainer],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { repliedUser: false },
      }).catch(() => null);
    });

    collector.on('end', (_collected, reason) => {
      activeGames.delete(gameKey);
      if (reason === 'time') {
        const timeoutContainer = buildFunContainer({
          header: '⏰ **Time\'s Up!**',
          body: `Nobody guessed in time! The secret number was **${secret}**.`,
        });
        message.channel.send({
          components: [timeoutContainer],
          flags: MessageFlags.IsComponentsV2,
        }).catch(() => null);
      }
    });
  },
};
