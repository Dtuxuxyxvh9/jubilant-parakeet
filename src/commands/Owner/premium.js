const {
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder
} = require('discord.js');

const DURATION_UNITS = {
  h: 60 * 60 * 1000,
  hr: 60 * 60 * 1000,
  hrs: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
  days: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  weeks: 7 * 24 * 60 * 60 * 1000,
  m: 30 * 24 * 60 * 60 * 1000,
  mo: 30 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000,
  months: 30 * 24 * 60 * 60 * 1000,
  y: 365 * 24 * 60 * 60 * 1000,
  yr: 365 * 24 * 60 * 60 * 1000,
  yrs: 365 * 24 * 60 * 60 * 1000,
  year: 365 * 24 * 60 * 60 * 1000,
  years: 365 * 24 * 60 * 60 * 1000,
};

function parseDurationArg(input) {
  if (!input) return { ok: true, isPermanent: true, ms: null };
  const lower = input.trim().toLowerCase();
  if (['p', 'perm', 'permanent', 'lifetime'].includes(lower)) {
    return { ok: true, isPermanent: true, ms: null };
  }

  const match = lower.match(/^(\d+)(h|hr|hrs|d|day|days|w|week|weeks|m|mo|month|months|y|yr|yrs|year|years)$/);
  if (!match) return { ok: false };

  const amount = parseInt(match[1], 10);
  if (amount <= 0) return { ok: false };

  return {
    ok: true,
    isPermanent: false,
    ms: amount * DURATION_UNITS[match[2]],
  };
}

function resolveGuildTarget(args, currentGuild) {
  const first = args[0]?.trim();
  if (!first) {
    return { guildId: currentGuild?.id || null, remainingArgs: [] };
  }

  if (['here', 'this', 'current'].includes(first.toLowerCase())) {
    return { guildId: currentGuild?.id || null, remainingArgs: args.slice(1) };
  }

  if (/^\d{17,20}$/.test(first)) {
    return { guildId: first, remainingArgs: args.slice(1) };
  }

  // Allow `.premium add 30d` directly in the current guild
  if (parseDurationArg(first).ok) {
    return { guildId: currentGuild?.id || null, remainingArgs: args };
  }

  return { invalidArg: first };
}

function replyContainer(message, lines) {
  const container = new ContainerBuilder();
  lines.forEach((content, idx) => {
    if (idx > 0) container.addSeparatorComponents(new SeparatorBuilder());
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(content));
  });
  return message.reply({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { repliedUser: false },
  });
}

module.exports = {
  name: 'premium',
  aliases: ['prem', 'serverpremium', 'guildpremium'],
  category: 'Owner',
  description: 'Grant or manage server premium access (unlocks server branding for admins).',
  usage: '<add|remove|status|list|clear> [guildId|here] [duration]',
  example: 'premium add 123456789012345678 30d',
  args: false,
  owner: true,

  async execute(message, args, client, prefix) {
    const sub = args[0]?.toLowerCase();
    const usedPrefix = prefix || client.prefix || '.';

    if (!sub) {
      return replyContainer(message, [
        `### ${client.emoji.info} Server Premium Management`,
        `> **\`${usedPrefix}premium add [guildId|here] [duration]\`**\n╰ Grants premium to a server (default: current server, permanent).\n\n` +
        `> **\`${usedPrefix}premium remove [guildId|here]\`**\n╰ Revokes premium from a server.\n\n` +
        `> **\`${usedPrefix}premium status [guildId|here]\`**\n╰ Checks a server's premium status.\n\n` +
        `> **\`${usedPrefix}premium list\`**\n╰ Lists all servers with active premium.\n\n` +
        `> **\`${usedPrefix}premium clear\`**\n╰ Removes premium from all servers.`,
        `-# Durations: 24h, 7d, 2w, 1m, 1y, permanent`
      ]);
    }

    if (['add', 'give', 'grant'].includes(sub)) {
      const target = resolveGuildTarget(args.slice(1), message.guild);
      if (target.invalidArg) {
        return replyContainer(message, [
          `**${client.emoji.warn} Invalid server ID or duration: \`${target.invalidArg}\`.**\nUse a valid 17–20 digit Server ID (or \`here\`), plus an optional duration like \`30d\` or \`permanent\`.`
        ]);
      }
      if (!target.guildId) {
        return replyContainer(message, [
          `**${client.emoji.warn} Please specify a Server ID.**`
        ]);
      }

      const durationArg = target.remainingArgs[0];
      const parsedDuration = parseDurationArg(durationArg);
      if (!parsedDuration.ok) {
        return replyContainer(message, [
          `**${client.emoji.warn} Invalid duration format.**\nExamples: \`24h\`, \`7d\`, \`2w\`, \`1m\`, \`1y\`, \`permanent\`.`
        ]);
      }

      const existing = client.db.premium.get(target.guildId);
      let expiresAt = null;
      if (!parsedDuration.isPermanent) {
        const now = Date.now();
        const remainingMs = existing?.expiresAt
          ? Math.max(0, new Date(existing.expiresAt).getTime() - now)
          : 0;
        expiresAt = new Date(now + remainingMs + parsedDuration.ms);
      }

      client.db.premium.set(target.guildId, message.author.id, expiresAt);

      const guildObj = client.guilds.cache.get(target.guildId);
      const guildLabel = guildObj ? `**${guildObj.name}** (\`${target.guildId}\`)` : `\`${target.guildId}\``;
      const expiryLabel = expiresAt
        ? `Expiring <t:${Math.floor(expiresAt.getTime() / 1000)}:R>`
        : `**Permanent**`;

      const verb = existing ? (parsedDuration.isPermanent ? 'Updated' : 'Extended') : 'Granted';
      return replyContainer(message, [
        `**${client.emoji.check} ${verb} Server Premium for ${guildLabel}.**\n` +
        `**${client.emoji.dot} Status:** ${expiryLabel}\n` +
        `**${client.emoji.dot} Unlocked:** Server Administrators can now use \`${usedPrefix}branding\`.`
      ]);
    }

    if (['remove', 'del', 'delete', 'revoke'].includes(sub)) {
      const target = resolveGuildTarget(args.slice(1), message.guild);
      if (target.invalidArg || !target.guildId) {
        return replyContainer(message, [
          `**${client.emoji.warn} Provide a valid Server ID (or run inside the server).**`
        ]);
      }

      const existing = client.db.premium.get(target.guildId);
      if (!existing) {
        return replyContainer(message, [
          `**${client.emoji.info} Server \`${target.guildId}\` does not have active Premium.**`
        ]);
      }

      client.db.premium.delete(target.guildId);
      const guildObj = client.guilds.cache.get(target.guildId);
      const guildLabel = guildObj ? `**${guildObj.name}** (\`${target.guildId}\`)` : `\`${target.guildId}\``;

      return replyContainer(message, [
        `**${client.emoji.check} Removed Server Premium from ${guildLabel}.**`
      ]);
    }

    if (['status', 'check', 'info'].includes(sub)) {
      const target = resolveGuildTarget(args.slice(1), message.guild);
      if (target.invalidArg || !target.guildId) {
        return replyContainer(message, [
          `**${client.emoji.warn} Provide a valid Server ID (or run inside the server).**`
        ]);
      }

      const data = client.db.premium.get(target.guildId);
      const guildObj = client.guilds.cache.get(target.guildId);
      const guildLabel = guildObj ? `**${guildObj.name}** (\`${target.guildId}\`)` : `\`${target.guildId}\``;

      if (!data) {
        return replyContainer(message, [
          `**${client.emoji.info} ${guildLabel} does not have active Premium.**`
        ]);
      }

      const expiryText = data.expiresAt
        ? `Expiring <t:${Math.floor(new Date(data.expiresAt).getTime() / 1000)}:R>`
        : `Permanent`;
      const addedByText = data.addedBy ? `<@${data.addedBy}> (\`${data.addedBy}\`)` : 'Unknown';

      return replyContainer(message, [
        `### ${client.emoji.check} Server Premium Status`,
        `**${client.emoji.dot} Server:** ${guildLabel}\n` +
        `**${client.emoji.dot} Plan:** ${expiryText}\n` +
        `**${client.emoji.dot} Granted By:** ${addedByText}`
      ]);
    }

    if (['list', 'show'].includes(sub)) {
      const entries = client.db.premium.getAll();
      if (!entries.length) {
        return replyContainer(message, [
          `**${client.emoji.info} No servers currently have active Premium.**`
        ]);
      }

      const lines = entries.slice(0, 20).map((entry, i) => {
        const guildObj = client.guilds.cache.get(entry.guildId);
        const name = guildObj ? guildObj.name : 'Unknown Server';
        const expiry = entry.expiresAt
          ? `Expires <t:${Math.floor(new Date(entry.expiresAt).getTime() / 1000)}:R>`
          : 'Permanent';
        return `**\`${String(i + 1).padStart(2, '0')}.\`** **${name}** (\`${entry.guildId}\`) — ${expiry}`;
      });

      const footer = entries.length > 20 ? `\n-# Showing first 20 of ${entries.length} servers` : '';
      return replyContainer(message, [
        `### ${client.emoji.check} Premium Servers [${entries.length}]`,
        lines.join('\n') + footer
      ]);
    }

    if (sub === 'clear') {
      const res = client.db.premium.clear();
      const count = res.changes || 0;
      return replyContainer(message, [
        `**${client.emoji.check} Cleared Premium from \`${count}\` server${count !== 1 ? 's' : ''}.**`
      ]);
    }

    return replyContainer(message, [
      `**${client.emoji.warn} Unknown subcommand \`${sub}\`.** Run \`${usedPrefix}premium\` for usage.`
    ]);
  },
};
