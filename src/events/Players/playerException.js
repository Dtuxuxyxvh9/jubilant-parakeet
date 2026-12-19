const {
  ContainerBuilder,
  TextDisplayBuilder,
  MessageFlags
} = require("discord.js");

const scRetryGuilds = new Set();

function sendPlayerNotice(channel, text) {
  if (!channel) return;
  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
  channel.send({
    components: [container],
    flags: MessageFlags.IsComponentsV2
  }).catch(() => null);
}

module.exports = {
  name: "playerException",
  run: async (client, player, reason) => {
    try {
      client.logger?.log(
        `Player Exception: ${JSON.stringify(reason)}`,
        "error"
      );

      const guild = client.guilds.cache.get(player.guildId);
      if (!guild) return;
      const channel = client.channels.cache.get(player.textId);
      const failedTrack = player.queue?.current || player.queue?.previous?.[0];

      if (failedTrack && !scRetryGuilds.has(player.guildId)) {
        const searchQuery = `${failedTrack.author || ""} ${failedTrack.title || ""}`.trim();
        scRetryGuilds.add(player.guildId);

        const cleanupTimer = setTimeout(() => scRetryGuilds.delete(player.guildId), 5000);
        cleanupTimer.unref?.();

        try {
          if (searchQuery) {
            const scResult = await client.manager.search(`scsearch:${searchQuery}`, {
              engine: "scsearch",
              requester: failedTrack.requester || client.user,
            });

            if (scResult?.tracks?.length > 0) {
              const scTrack = scResult.tracks[0];
              player.queue.unshift(scTrack);
              if (!player.playing && !player.paused) {
                await player.play();
              } else {
                player.skip();
              }

              sendPlayerNotice(
                channel,
                `**${client.emoji.warn} Stream restricted → playing **${scTrack.title}** from SoundCloud!**`
              );
              return;
            }
          }
        } catch (fallbackErr) {
          client.logger?.log(`SoundCloud fallback error: ${fallbackErr.message}`, "error");
        }
      }

      if (player.data?.get("autoplay")) {
        player.data.delete("autoplay");
      }

      if (player && !player.destroyed) {
        sendPlayerNotice(
          channel,
          `**${client.emoji.warn} Playback error occurred.**\n` +
          `**${client.emoji.info} ${player.queue.length > 0 ? "Skipping track..." : "Stopping player..."}**`
        );

        if (player.queue.length > 0) {
          player.skip();
        } else {
          try {
            await player.destroy();
          } catch (e) {
            if (client.manager.players.has(player.guildId)) {
              client.manager.players.delete(player.guildId);
            }
            if (client.manager.shoukaku) {
              client.manager.shoukaku.leaveVoiceChannel(player.guildId).catch(() => null);
            }
          }
        }
      }
    } catch (err) {
      client.logger?.log(
        `Error handling player exception: ${err.message}`,
        "error"
      );
    }
  },
};
