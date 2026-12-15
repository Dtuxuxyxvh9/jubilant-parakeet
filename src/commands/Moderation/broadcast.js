const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  EmbedBuilder,
  MessageFlags,
  ComponentType,
  PermissionFlagsBits
} = require('discord.js');

const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

function buildNoticeContainer(title, body) {
  const container = new ContainerBuilder();
  if (title) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(title));
    container.addSeparatorComponents(new SeparatorBuilder());
  }
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
  return container;
}

function parseRawArgs(message, client) {
  const raw = message.content || '';
  const prefixMatch = raw.match(new RegExp(`^<@!?${client.user.id}>\\s*`));
  let withoutPrefix = raw;

  if (prefixMatch) {
    withoutPrefix = raw.slice(prefixMatch[0].length);
  } else {
    const guildPrefix = client.db?.prefixes?.get?.(message.guild.id)?.prefix || client.prefix || '.';
    if (withoutPrefix.startsWith(guildPrefix)) {
      withoutPrefix = withoutPrefix.slice(guildPrefix.length);
    }
  }

  return withoutPrefix.trimStart().replace(/^\S+\s*/, '');
}

function parseBroadcastInput(message, args, client) {
  let remaining = parseRawArgs(message, client);
  let targetChannel = message.channel;
  let explicitChannel = false;
  let asEmbed = false;

  // Allow optional [#channel] and [--embed|-e] in either order at the start
  for (let i = 0; i < 2; i++) {
    const trimmed = remaining.trimStart();
    if (!trimmed) break;

    const flagMatch = trimmed.match(/^(--embed|-e)(?=\s|$)/i);
    if (flagMatch && !asEmbed) {
      asEmbed = true;
      remaining = trimmed.slice(flagMatch[0].length).replace(/^[ \t]+/, '');
      continue;
    }

    const chMatch = trimmed.match(/^(?:<#(\d{17,20})>|(\d{17,20}))(?=\s|$)/);
    if (chMatch && !explicitChannel) {
      const chId = chMatch[1] || chMatch[2];
      const resolved = message.guild.channels.cache.get(chId);
      if (resolved) {
        targetChannel = resolved;
        explicitChannel = true;
        remaining = trimmed.slice(chMatch[0].length).replace(/^[ \t]+/, '');
        continue;
      }
      if (chMatch[1]) {
        return { invalidChannelId: chId };
      }
    }

    break;
  }

  // Fallback if args was supplied directly in tests without matching message.content
  if (!remaining && args && args.length > 0 && !explicitChannel && !asEmbed) {
    const tokens = [...args];
    for (let i = 0; i < 2 && tokens.length > 0; i++) {
      if (/^(--embed|-e)$/i.test(tokens[0]) && !asEmbed) {
        asEmbed = true;
        tokens.shift();
        continue;
      }
      const chMatch = tokens[0].match(/^(?:<#(\d{17,20})>|(\d{17,20}))$/);
      if (chMatch && !explicitChannel) {
        const chId = chMatch[1] || chMatch[2];
        const resolved = message.guild.channels.cache.get(chId);
        if (resolved) {
          targetChannel = resolved;
          explicitChannel = true;
          tokens.shift();
          continue;
        }
        if (chMatch[1]) {
          return { invalidChannelId: chId };
        }
      }
      break;
    }
    remaining = tokens.join(' ');
  }

  return {
    targetChannel,
    explicitChannel,
    asEmbed,
    text: remaining.trim(),
  };
}

async function prepareAttachments(message) {
  if (!message.attachments || message.attachments.size === 0) {
    return { files: [], canDeleteSource: true };
  }

  const files = [];
  let canDeleteSource = true;

  for (const attachment of message.attachments.values()) {
    if (attachment.size && attachment.size > MAX_ATTACHMENT_BYTES) {
      files.push({ attachment: attachment.url, name: attachment.name });
      canDeleteSource = false;
      continue;
    }
    try {
      const res = await fetch(attachment.url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      files.push({ attachment: buffer, name: attachment.name || 'attachment' });
    } catch (_) {
      files.push({ attachment: attachment.url, name: attachment.name || 'attachment' });
      canDeleteSource = false;
    }
  }

  return { files, canDeleteSource };
}

function checkChannelPermissions(guild, member, channel, isBotOwner, needEmbed) {
  if (!channel || channel.guildId !== guild.id || typeof channel.send !== 'function' || channel.isDMBased?.()) {
    return 'Please select a valid text channel in this server.';
  }

  if (!isBotOwner) {
    const memberPerms = member.permissionsIn(channel);
    if (!memberPerms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
      return `You don't have permission to view or send messages in ${channel}.`;
    }
  }

  const botMember = guild.members.me;
  const botPerms = botMember ? channel.permissionsFor(botMember) : null;
  const required = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
  if (needEmbed) required.push(PermissionFlagsBits.EmbedLinks);

  if (!botPerms || !botPerms.has(required)) {
    const missing = needEmbed ? '`View Channel`, `Send Messages`, and `Embed Links`' : '`View Channel` and `Send Messages`';
    return `I need ${missing} permissions in ${channel}.`;
  }

  return null;
}

async function deliverBroadcast({ targetChannel, text, embedTitle, embedImageUrl, asEmbed, files, canMentionAll, client, sourceMessage }) {
  const allowedMentions = canMentionAll
    ? { parse: ['users', 'roles', 'everyone'] }
    : { parse: ['users'] };

  const payload = { allowedMentions };
  if (files && files.length > 0) {
    payload.files = files;
  }

  if (asEmbed) {
    const embed = new EmbedBuilder()
      .setColor(client.color || '#00D4FF')
      .setDescription(text || null);

    if (embedTitle) embed.setTitle(embedTitle);
    if (embedImageUrl) embed.setImage(embedImageUrl);
    embed.setTimestamp();
    payload.embeds = [embed];
  } else {
    payload.content = text;
  }

  const sent = await targetChannel.send(payload);
  return sent;
}

module.exports = {
  name: 'broadcast',
  aliases: ['announce', 'say', 'bcast'],
  category: 'Moderation',
  description: 'Send a plain or embedded message via the bot to the current or a target channel.',
  usage: '[#channel] [--embed] [message]',
  example: 'broadcast #announcements --embed Server event starts in 10 minutes!',
  args: false,
  cooldown: 3,
  userPerms: ['Administrator'],
  botPerms: ['SendMessages'],
  owner: false,

  async execute(message, args, client, prefix) {
    if (!message.guild) {
      return message.reply({
        components: [buildNoticeContainer(`${client.emoji?.cross || '❌'} **Server Only**`, 'This command can only be used inside a server.')],
        flags: MessageFlags.IsComponentsV2,
      });
    }

    const isBotOwner = Boolean(client.config?.ownerID?.includes(message.author.id));
    const isAdmin = Boolean(message.member?.permissions?.has(PermissionFlagsBits.Administrator));

    if (!isBotOwner && !isAdmin) {
      return message.reply({
        components: [buildNoticeContainer(`${client.emoji?.warn || '⚠️'} **Permission Denied**`, 'You need the **Administrator** permission to use this command.')],
        flags: MessageFlags.IsComponentsV2,
      });
    }

    const parsed = parseBroadcastInput(message, args, client);
    if (parsed.invalidChannelId) {
      return message.reply({
        components: [buildNoticeContainer(`${client.emoji?.warn || '⚠️'} **Channel Not Found**`, `Could not find channel <#${parsed.invalidChannelId}> in this server.`)],
        flags: MessageFlags.IsComponentsV2,
      });
    }

    const { targetChannel, asEmbed, text } = parsed;
    const hasAttachments = Boolean(message.attachments && message.attachments.size > 0);
    const canMentionAll = isBotOwner || Boolean(message.member?.permissions?.has(PermissionFlagsBits.MentionEveryone));

    const permError = checkChannelPermissions(message.guild, message.member, targetChannel, isBotOwner, asEmbed);
    if (permError) {
      return message.reply({
        components: [buildNoticeContainer(`${client.emoji?.cross || '❌'} **Missing Permissions**`, permError)],
        flags: MessageFlags.IsComponentsV2,
      });
    }

    // Direct mode: text or attachments provided
    if (text || hasAttachments) {
      if (asEmbed && text.length > 4096) {
        return message.reply({
          components: [buildNoticeContainer(`${client.emoji?.warn || '⚠️'} **Message Too Long**`, 'Embed descriptions cannot exceed **4096** characters.')],
          flags: MessageFlags.IsComponentsV2,
        });
      }
      if (!asEmbed && text.length > 2000) {
        return message.reply({
          components: [buildNoticeContainer(`${client.emoji?.warn || '⚠️'} **Message Too Long**`, 'Plain messages cannot exceed **2000** characters. Use `--embed` for up to 4096 characters.')],
          flags: MessageFlags.IsComponentsV2,
        });
      }

      const { files, canDeleteSource } = await prepareAttachments(message);
      const sent = await deliverBroadcast({
        targetChannel,
        text,
        asEmbed,
        files,
        canMentionAll,
        client,
        sourceMessage: message,
      });

      if (targetChannel.id === message.channel.id) {
        if (canDeleteSource && typeof message.delete === 'function') {
          await message.delete().catch(() => null);
        }
        return sent;
      }

      const jumpText = sent?.url ? `\n[Jump to Message](${sent.url})` : '';
      return message.reply({
        components: [buildNoticeContainer(
          `### ${client.emoji?.check || '✅'} Broadcast Sent`,
          `Message delivered to ${targetChannel}.${jumpText}`
        )],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { repliedUser: false },
      });
    }

    // Interactive composer mode when no message text/attachment is given
    const usedPrefix = prefix || client.prefix || '.';
    const plainBtnId = `broadcast_plain_${message.id}`;
    const embedBtnId = `broadcast_embed_${message.id}`;
    const cancelBtnId = `broadcast_cancel_${message.id}`;

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(plainBtnId).setLabel('Send Plain Message').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(embedBtnId).setLabel('Send Embed').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(cancelBtnId).setLabel('Cancel').setStyle(ButtonStyle.Danger)
    );

    const panel = new ContainerBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `### 📢 Broadcast Composer\n-# Target Channel: ${targetChannel} • Requested by ${message.author.displayName || message.author.username}`
      ))
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `Choose how you want to send your message via **${client.user.username}**, or send directly next time with:\n` +
        `\`${usedPrefix}broadcast [#channel] [--embed] <message>\``
      ))
      .addActionRowComponents(row);

    const promptMsg = await message.reply({
      components: [panel],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { repliedUser: false },
    });

    const collector = promptMsg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 120_000,
    });

    collector.on('collect', async (btnInteraction) => {
      if (btnInteraction.user.id !== message.author.id) {
        return btnInteraction.reply({
          components: [buildNoticeContainer(null, `${client.emoji?.cross || '❌'} Only ${message.author.username} can use this composer.`)],
          flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        });
      }

      if (btnInteraction.customId === cancelBtnId) {
        collector.stop('cancelled');
        return btnInteraction.update({
          components: [buildNoticeContainer(`### ${client.emoji?.cross || '❌'} Cancelled`, 'Broadcast cancelled.')],
          flags: MessageFlags.IsComponentsV2,
        });
      }

      const useEmbed = btnInteraction.customId === embedBtnId;
      const modalId = `broadcast_modal_${message.id}_${useEmbed ? 'embed' : 'plain'}`;

      const modal = new ModalBuilder()
        .setCustomId(modalId)
        .setTitle(useEmbed ? 'Send Embed Broadcast' : 'Send Plain Broadcast');

      const rows = [];
      if (useEmbed) {
        rows.push(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('broadcast_title')
              .setLabel('Title (optional)')
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
              .setMaxLength(256)
          )
        );
      }

      rows.push(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('broadcast_body')
            .setLabel('Message')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(useEmbed ? 4000 : 2000)
        )
      );

      if (useEmbed) {
        rows.push(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('broadcast_image')
              .setLabel('Image URL (optional)')
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
          )
        );
      }

      modal.addComponents(...rows);
      await btnInteraction.showModal(modal);

      try {
        const modalSubmit = await btnInteraction.awaitModalSubmit({
          time: 300_000,
          filter: (i) => i.customId === modalId && i.user.id === message.author.id,
        });

        const body = modalSubmit.fields.getTextInputValue('broadcast_body').trim();
        const title = useEmbed ? modalSubmit.fields.getTextInputValue('broadcast_title').trim() : '';
        const imageUrl = useEmbed ? modalSubmit.fields.getTextInputValue('broadcast_image').trim() : '';

        if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
          return modalSubmit.reply({
            components: [buildNoticeContainer(`${client.emoji?.warn || '⚠️'} **Invalid Image URL**`, 'Image URL must start with `http://` or `https://`.')],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          });
        }

        const livePermError = checkChannelPermissions(message.guild, message.member, targetChannel, isBotOwner, useEmbed);
        if (livePermError) {
          return modalSubmit.reply({
            components: [buildNoticeContainer(`${client.emoji?.cross || '❌'} **Missing Permissions**`, livePermError)],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          });
        }

        const sent = await deliverBroadcast({
          targetChannel,
          text: body,
          embedTitle: title,
          embedImageUrl: imageUrl,
          asEmbed: useEmbed,
          files: [],
          canMentionAll,
          client,
          sourceMessage: message,
        });

        collector.stop('sent');

        if (targetChannel.id === message.channel.id) {
          await modalSubmit.deferUpdate().catch(() => null);
          await promptMsg.delete().catch(() => null);
          await message.delete().catch(() => null);
          return sent;
        }

        const jumpText = sent?.url ? `\n[Jump to Message](${sent.url})` : '';
        return modalSubmit.update({
          components: [buildNoticeContainer(
            `### ${client.emoji?.check || '✅'} Broadcast Sent`,
            `Message delivered to ${targetChannel}.${jumpText}`
          )],
          flags: MessageFlags.IsComponentsV2,
        });
      } catch (err) {
        if (err?.code !== 'InteractionCollectorError') {
          console.error('[Broadcast Modal Error]', err);
        }
      }
    });

    collector.on('end', (_collected, reason) => {
      if (reason === 'time') {
        promptMsg.edit({
          components: [buildNoticeContainer('⏰ **Composer Timed Out**', 'Run the command again to send a broadcast.')],
          flags: MessageFlags.IsComponentsV2,
        }).catch(() => null);
      }
    });
  },
};
