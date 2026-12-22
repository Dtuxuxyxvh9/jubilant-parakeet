# MusicBot (Lavalink + Components V2)

A fast, shard-ready Discord music bot powered by **discord.js v14**, **Lavalink** (`kazagumo` / `shoukaku`), Discord **Components V2** panels, custom server emojis (`src/emojis.js`), **slash + prefix commands**, **24/7 voice mode**, **liked songs**, and an HTTP **Stats API** (`PORT` / `/api/stats` & `/health`).

## Requirements

- **Node.js** `22.12+`
- A running **Lavalink v4** server

## Setup

1. Copy `.env.example` to `.env` and fill in your `DISCORD_TOKEN` and Lavalink node settings (`LAVALINK_NAME`, `LAVALINK_URL`, `LAVALINK_AUTH`, `LAVALINK_SECURE` or `NODES_JSON`).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the bot:
   ```bash
   npm start
   ```
   Or run with `npm run shard` / `start.bat` / `start-shard.bat`.

## Commands (Slash & Prefix)

Default prefix is `.` (configurable via `PREFIX` in `.env` or `/setprefix` / `.setprefix`):

- **Playback:** `/play` (`.p`), `/search` (`.find`), `/nowplaying` (`.np`), `/pause`, `/resume`, `/skip` (`.s`), `/previous` (`.prev`), `/stop` (`.dc`), `/seek`, `/volume` (`.vol`), `/loop` (`.l`), `/autoplay` (`.ap`), `/filter` (`.eq`), `/lyrics` (`.ly`)
- **Queue:** `/queue` (`.q`), `/remove` (`.rm`), `/move` (`.mv`), `/jump` (`.skipto`), `/clear` (`.cq`), `/shuffle` (`.sh`)
- **Favourites:** `/like` (`.fav`), `/unlike` (`.unfav`), `/showliked` (`.liked`), `/playliked` (`.pfav`)
- **Settings:** `/247`, `/setprefix` (`.prefix`), `/language` (`.lang`), `/help` (`.h`)

## Scripts

```bash
npm start        # Startup check + slash command deploy + ShardingManager + Stats API
npm run shard    # Same as npm start (via shard.js)
npm run deploy   # Force re-register slash commands
npm run check    # Syntax-check all JS files and language JSONs
npm test         # Run unit tests
```
