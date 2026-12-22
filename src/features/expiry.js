'use strict';

const { ContainerBuilder, MessageFlags, TextDisplayBuilder } = require('discord.js');
const config = require('../config');
const emojis = require('../emojis');
const stores = require('../core/stores');
const log = require('../core/logger').createLogger('expiry');

async function cleanExpired(client) {
    try {
        const { expiredGuilds, expiredUsers } = await stores.popExpiredPremium();
        if (expiredGuilds.length || expiredUsers.length) {
            log.info(`Cleaned expired premium: ${expiredUsers.length} user(s), ${expiredGuilds.length} server(s)`);
        }

        const expiredNoPrefix = await stores.popExpiredNoPrefix();
        for (const entry of expiredNoPrefix) {
            log.info(`Expired no-prefix access for ${entry.userId}`);
            try {
                const user = await client.users.fetch(entry.userId);
                if (user) {
                    const c = new ContainerBuilder().setAccentColor(config.bot.color)
                        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
                            `${emojis.info ? `${emojis.info} ` : ''}**Your Global No-Prefix Access has expired.**\n`
                            + 'You will need the server prefix again to run text commands.',
                        ));
                    await user.send({ components: [c], flags: MessageFlags.IsComponentsV2 });
                }
            } catch {
                // Ignore DM closed errors
            }
        }
    } catch (error) {
        log.warn('Expiry cleanup error:', error.message);
    }
}

function startExpiryCleaner(client) {
    const timer = setInterval(() => {
        cleanExpired(client);
    }, 60_000);
    timer.unref?.();
    return () => clearInterval(timer);
}

module.exports = { cleanExpired, startExpiryCleaner };
