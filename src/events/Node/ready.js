

let isRejoining247 = false;

module.exports = {
  name: "ready",
  run: async (client, name) => {
    client.logger.log(`Lavalink "${name}" connected.`, "ready");
    if (isRejoining247) return;
    isRejoining247 = true;

    try {
      const maindata = client.db.twofourseven.getAll();
      client.logger.log(
        `Auto Reconnect found ${maindata.length
          ? `${maindata.length} queue${maindata.length > 1 ? "s" : ""}. Resuming all auto reconnect queue`
          : "0 queue"
        }`,
        "ready",
      );

      for (const data of maindata) {
        try {
          const existing = client.manager.players.get(data.guildId);
          if ((existing && existing.voiceId) || client.manager.shoukaku.connections.has(data.guildId)) {
            continue;
          }

          const guild = client.guilds.cache.get(data.guildId);
          if (!guild) {
            client.db.twofourseven.delete(data.guildId);
            continue;
          }

          const channel = client.channels.cache.get(data.textId);
          const voice = client.channels.cache.get(data.voiceId);

          if (!channel || !voice || !voice.isVoiceBased?.()) {
            client.logger.log(
              `Auto Reconnect: Channels not found for guild ${data.guildId}. Cleaning up database entry.`,
              "warn"
            );
            client.db.twofourseven.delete(data.guildId);
            continue;
          }

          const botMember = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
          if (!botMember) {
            continue;
          }

          const permissions = voice.permissionsFor(botMember);
          if (!permissions || !permissions.has(['Connect', 'Speak'])) {
            client.logger.log(
              `Auto Reconnect: Missing permissions for voice channel in guild ${data.guildId}. Cleaning up database entry.`,
              "warn"
            );
            client.db.twofourseven.delete(data.guildId);
            continue;
          }

          await client.manager.createPlayer({
            guildId: data.guildId,
            voiceId: data.voiceId,
            textId: data.textId,
            deaf: true,
            volume: 80,
          });

          client.logger.log(
            `Auto Reconnect: Successfully reconnected to ${voice.name} in ${voice.guild.name}`,
            "ready"
          );

          await new Promise((resolve) =>
            setTimeout(resolve, Math.floor(Math.random() * (780 - 500 + 1)) + 500),
          );
        } catch (error) {
          const msg = String(error?.message || "");
          if (msg.includes('Session not found')) {
            client.logger.log(
              `Auto Reconnect: Transient Lavalink session error for guild ${data.guildId}, keeping 24/7 entry.`,
              "warn"
            );
          } else if (msg.includes('missing connection endpoint') || msg.includes('voice connection')) {
            client.logger.log(
              `Auto Reconnect: Voice connection failed for guild ${data.guildId}. Cleaning up database entry.`,
              "warn"
            );
            try {
              client.db.twofourseven.delete(data.guildId);
            } catch (deleteError) {
              client.logger.log(
                `Auto Reconnect: Failed to clean up database entry for guild ${data.guildId}`,
                "error"
              );
            }
          } else {
            client.logger.log(
              `Auto Reconnect: Failed to reconnect for guild ${data.guildId}: ${error.message}`,
              "error"
            );
            console.error(`[Auto Reconnect Error]`, error);
          }
        }
      }
    } finally {
      isRejoining247 = false;
    }
  },
};
