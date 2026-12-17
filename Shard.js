require("dotenv").config();

const http = require("http");
const config = require("./src/config");
const { ClusterManager } = require("discord-hybrid-sharding");

const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 25609);
const WEBSITE_ORIGIN = "https://auralis.pntr.dev";

const manager = new ClusterManager("./index.js", {
  totalShards: "auto",
  shardsPerCluster: 1,
  mode: "process",
  token: config.token,
  respawn: true,
  restarts: { max: 5, interval: 1000 },
  execArgv: ["--no-warnings"],
});

let latestStats = {
  online: false,
  guilds: 0,
  users: 0,
  updatedAt: null,
};

let statsRefreshing = false;

async function refreshStats() {
  if (statsRefreshing) return;
  statsRefreshing = true;

  try {
    const clusterStats = await manager.broadcastEval((client) => {
      if (!client.isReady()) {
        return { ready: false, guilds: 0, users: 0 };
      }

      return {
        ready: true,
        guilds: client.guilds.cache.size,
        // Sum of cached member counts across served guilds. A person in
        // multiple servers can be counted more than once.
        users: client.guilds.cache.reduce(
          (total, guild) => total + (guild.memberCount || 0),
          0
        ),
      };
    });

    const readyClusters = clusterStats.filter((item) => item && item.ready);
    const allReady = clusterStats.length > 0 && readyClusters.length === clusterStats.length;

    latestStats = {
      online: allReady,
      guilds: readyClusters.reduce((sum, item) => sum + item.guilds, 0),
      users: readyClusters.reduce((sum, item) => sum + item.users, 0),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error("[Stats API] Could not collect cluster stats:", error.message);
    latestStats = { ...latestStats, online: false };
  } finally {
    statsRefreshing = false;
  }
}

const server = http.createServer((req, res) => {
  const origin = req.headers.origin;
  if (origin === WEBSITE_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", WEBSITE_ORIGIN);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  if (req.method !== "GET") {
    res.writeHead(405);
    return res.end(JSON.stringify({ error: "Method not allowed" }));
  }

  if (req.url === "/health") {
    res.writeHead(200);
    return res.end(JSON.stringify({ ok: true }));
  }

  if (req.url === "/api/stats") {
    res.writeHead(200);
    return res.end(JSON.stringify(latestStats));
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[Stats API] Listening on 0.0.0.0:${PORT}`);
});

manager.on("clusterCreate", (cluster) => {
  console.log(`[ShardManager] Launched cluster ${cluster.id}`);
});

manager.spawn({ timeout: -1 });

setInterval(refreshStats, 15000);
refreshStats();
