'use strict';

// Start the bot with: npm start, npm run shard, node index.js, node shard.js, start.bat, or start-shard.bat.
// 1) Node.js version and npm packages
require('./src/setup/bootstrap').run();
// 2) Configuration, Discord token, Lavalink nodes, stats API, then the sharding manager
require('./src/setup/launcher').main();
