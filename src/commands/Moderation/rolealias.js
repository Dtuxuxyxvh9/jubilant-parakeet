const {
  ContainerBuilder,
  TextDisplayBuilder,
  MessageFlags,
  PermissionFlagsBits
} = require('discord.js');

const dangerousPermissions = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageWebhooks,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.MentionEveryone,
  PermissionFlagsBits.ManageNicknames,
  PermissionFlagsBits.ManageEvents,
  PermissionFlagsBits.ManageThreads,
  PermissionFlagsBits.ManageEmojisAndStickers
];

const isRoleManager = (member) => (
  member.permissions.has(PermissionFlagsBits.ManageRoles)
  || member.permissions.has(PermissionFlagsBits.ManageGuild)
  || member.permissions.has(PermissionFlagsBits.Administrator)
);

const fetchRole = async (guild, roleId) => {
  try {
    return await guild.roles.fetch(roleId);
  } catch (error) {
    if (error.code === 10011) return null;
    throw error;
  }
};

const fetchMember = async (guild, memberId) => {
  try {
    return await guild.members.fetch(memberId);
  } catch (error) {
    if (error.code === 10007) return null;
    throw error;
  }
};

const respond = (target, content, ephemeral = false) => {
  const display = new TextDisplayBuilder().setContent(content);
  const container = new ContainerBuilder().addTextDisplayComponents(display);
  const flags = MessageFlags.IsComponentsV2 | (
    ephemeral && typeof target.isChatInputCommand === 'function'
      ? MessageFlags.Ephemeral
      : 0
  );
  return target.reply({
    components: [container],
    flags,
    allowedMentions: { parse: [] }
  });
};

const findRole = async (guild, input) => {
  if (!input) return null;
  const value = input.trim();
  const mention = value.match(/^<@&(\d+)>$/);
  const id = mention ? mention[1] : value;

  if (/^\d+$/.test(id)) {
    return guild.roles.cache.get(id) || await fetchRole(guild, id);
  }

  const name = value.replace(/^@/, '').toLowerCase();
  return guild.roles.cache.find(role => role.name.toLowerCase() === name) || null;
};

const runConfiguration = async (target, client, action, alias, role) => {
  const guild = target.guild;
  if (!guild || !target.author) return;

  const actor = guild.members.cache.get(target.author.id)
    || await fetchMember(guild, target.author.id);
  if (!actor) {
    await respond(target, 'I could not find your server membership.', true);
    return;
  }

  const requiredRoleId = client.db.roleAliases.getRequiredRole(guild.id);
  if (action === 'list') {
    const canView = isRoleManager(actor)
      || (requiredRoleId && actor.roles.cache.has(requiredRoleId));
    if (!canView) {
      await respond(target, 'You need `Manage Roles`, `Manage Server`, or the configured required role to view role aliases.', true);
      return;
    }

    const aliases = client.db.roleAliases.getForGuild(guild.id);
    const lines = aliases.length
      ? aliases.map(entry => `\`${entry.alias}\` → <@&${entry.roleId}>`)
      : ['No custom role aliases are configured.'];
    await respond(target, `**Custom Role Aliases**\nRequired role: ${requiredRoleId ? `<@&${requiredRoleId}>` : '`None`'}\n\n${lines.join('\n')}`, true);
    return;
  }

  if (action !== 'add' && action !== 'remove' && action !== 'reqrole') {
    await respond(target, 'Usage: `rolealias <add|remove|list|reqrole> [alias] [role]`', true);
    return;
  }

  if (guild.ownerId !== actor.id && !actor.permissions.has(PermissionFlagsBits.ManageGuild)) {
    await respond(target, 'You need `Manage Server` permission to configure role aliases.', true);
    return;
  }

  if (action === 'reqrole') {
    if (!alias && !role) {
      await respond(target, `Current required role: ${requiredRoleId ? `<@&${requiredRoleId}>` : '`None`'}\nUse \`rolealias reqrole @role\` to set it or \`rolealias reqrole off\` to clear it.`, true);
      return;
    }

    if (alias && ['off', 'none', 'clear'].includes(alias.toLowerCase())) {
      client.db.roleAliases.setRequiredRole(guild.id, null);
      await respond(target, 'The required role for role aliases has been cleared.');
      return;
    }

    if (!role || role.id === guild.id) {
      await respond(target, 'Please provide a valid server role.', true);
      return;
    }
    client.db.roleAliases.setRequiredRole(guild.id, role.id);
    await respond(target, `Members with <@&${role.id}> can now use role aliases.`);
    return;
  }

  const normalizedAlias = alias?.trim().toLowerCase();
  if (action === 'remove') {
    if (!normalizedAlias) {
      await respond(target, 'Usage: `rolealias remove <alias>`', true);
      return;
    }
    if (!client.db.roleAliases.get(guild.id, normalizedAlias)) {
      await respond(target, `The role alias \`${normalizedAlias}\` does not exist.`, true);
      return;
    }
    client.db.roleAliases.delete(guild.id, normalizedAlias);
    await respond(target, `Removed the role alias \`${normalizedAlias}\`.`);
    return;
  }

  if (!normalizedAlias || !role) {
    await respond(target, 'Usage: `rolealias add <alias> @role`', true);
    return;
  }
  if (!/^(?=.*[a-z0-9])[a-z0-9._-]{1,32}$/.test(normalizedAlias)) {
    await respond(target, 'Aliases must be 1–32 characters, contain at least one letter or number, and use only letters, numbers, `.`, `_`, or `-`.', true);
    return;
  }
  if (
    ['add', 'remove', 'list', 'reqrole'].includes(normalizedAlias)
    || client.commands.has(normalizedAlias)
    || client.aliases.has(normalizedAlias)
  ) {
    await respond(target, `\`${normalizedAlias}\` is already reserved by a bot command.`, true);
    return;
  }
  if (role.id === guild.id || role.managed) {
    await respond(target, 'That role cannot be assigned through a custom role alias.', true);
    return;
  }
  if (role.permissions.any(dangerousPermissions)) {
    await respond(target, 'Roles with powerful moderation or server-management permissions cannot be used as aliases.', true);
    return;
  }
  if (guild.ownerId !== actor.id && role.position >= actor.roles.highest.position) {
    await respond(target, 'You cannot configure an alias for a role at or above your highest role.', true);
    return;
  }

  const botMember = guild.members.me;
  if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
    await respond(target, 'I need `Manage Roles` permission to manage custom role aliases.', true);
    return;
  }
  if (role.position >= botMember.roles.highest.position) {
    await respond(target, 'I cannot manage that role because it is at or above my highest role.', true);
    return;
  }
  if (client.db.roleAliases.get(guild.id, normalizedAlias)) {
    await respond(target, `The alias \`${normalizedAlias}\` is already configured.`, true);
    return;
  }
  const existingAlias = client.db.roleAliases.getByRole(guild.id, role.id);
  if (existingAlias) {
    await respond(target, `That role already has the alias \`${existingAlias}\`.`, true);
    return;
  }

  client.db.roleAliases.set(guild.id, normalizedAlias, role.id);
  await respond(target, `Added \`${normalizedAlias}\` for <@&${role.id}>. Use \`${client.db.prefixes.get(guild.id)?.prefix || client.prefix}${normalizedAlias} @member\` to toggle it.`);
};

const executeAlias = async (message, args, roleId, client, alias) => {
  const guild = message.guild;
  const targetInput = args[0];
  const targetMatch = targetInput?.match(/^(?:<@!?(\d+)>|(\d+))$/);
  if (!targetMatch) {
    await respond(message, `Usage: \`${client.db.prefixes.get(guild.id)?.prefix || client.prefix}${alias} @member\``);
    return;
  }

  const actor = guild.members.cache.get(message.author.id)
    || await fetchMember(guild, message.author.id);
  if (!actor) {
    await respond(message, 'I could not find your server membership.');
    return;
  }
  const requiredRoleId = client.db.roleAliases.getRequiredRole(guild.id);
  const canUse = isRoleManager(actor)
    || (requiredRoleId && actor.roles.cache.has(requiredRoleId));
  if (!canUse) {
    const requirement = requiredRoleId ? `<@&${requiredRoleId}>` : '`Manage Roles`';
    await respond(message, `You need ${requirement} permission to use this role alias.`);
    return;
  }

  const role = guild.roles.cache.get(roleId) || await fetchRole(guild, roleId);
  if (!role || role.id === guild.id || role.managed) {
    await respond(message, 'This alias points to a role that can no longer be assigned.');
    return;
  }

  if (guild.ownerId !== actor.id && role.position >= actor.roles.highest.position) {
    await respond(message, 'You cannot manage this role because it is at or above your highest role.');
    return;
  }
  const botMember = guild.members.me;
  if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles) || role.position >= botMember.roles.highest.position) {
    await respond(message, 'I cannot manage this role. Check my `Manage Roles` permission and role position.');
    return;
  }

  const targetId = targetMatch[1] || targetMatch[2];
  const targetMember = guild.members.cache.get(targetId)
    || await fetchMember(guild, targetId);
  if (!targetMember) {
    await respond(message, 'I could not find that server member.');
    return;
  }

  if (!targetMember.roles.cache.has(role.id) && role.permissions.any(dangerousPermissions)) {
    await respond(message, 'This role now has powerful permissions and cannot be granted through a custom role alias.');
    return;
  }

  try {
    if (targetMember.roles.cache.has(role.id)) {
      await targetMember.roles.remove(role);
      await respond(message, `Removed **${role.name}** from ${targetMember.user.tag}.`);
    } else {
      await targetMember.roles.add(role);
      await respond(message, `Added **${role.name}** to ${targetMember.user.tag}.`);
    }
  } catch (error) {
    console.error(`[Role Alias] Failed to toggle role ${role.id} in guild ${guild.id}:`, error);
    await respond(message, `I couldn't update the role: ${error.message}`);
  }
};

module.exports = {
  name: 'rolealias',
  description: 'Manage custom role aliases.',
  category: 'Moderation',
  cooldown: 3,
  usage: '<add|remove|list|reqrole> [alias] [role]',
  prefixOnly: true,
  async execute(message, args, client) {
    const action = args[0]?.toLowerCase() || 'list';
    const alias = args[1];
    const roleInput = action === 'add' ? args.slice(2).join(' ') : args.slice(1).join(' ');
    const role = await findRole(message.guild, roleInput);
    await runConfiguration(message, client, action, alias, role);
  },
  executeAlias
};
