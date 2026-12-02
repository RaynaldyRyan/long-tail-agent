// Long Tail Agent server: dependency-free Node HTTP server.
// Run: node server.js  (PORT env optional, default 4173)
import { createServer as httpCreateServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { DEFAULT_WATCHLIST } from "./lib/demoData.js";
import { enrichToken } from "./lib/monitor.js";
import { isValidMint, getTokenSnapshot, DEFAULT_RPC_URL } from "./lib/solana.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const CACHE_TTL_MS = 30_000;

const STATIC = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
  "/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
  "/app.js": { file: "app.js", type: "text/javascript; charset=utf-8" }
};

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(payload);
}

export function createServer(options = {}) {
  const solanaCache = new Map();
  const deps = {
    fetchImpl: options.fetchImpl || globalThis.fetch,
    coingeckoApiKey: options.coingeckoApiKey ?? process.env.COINGECKO_API_KEY ?? "",
    solanaRpcUrl: options.solanaRpcUrl || process.env.SOLANA_RPC_URL || DEFAULT_RPC_URL,
    // Cache successful Solana snapshots for 5 minutes to stay well under
    // public-RPC rate limits.
    solanaSnapshot: async (mint) => {
      const hit = solanaCache.get(mint);
      if (hit && Date.now() - hit.at < hit.ttl) return hit.snapshot;
      const snapshot = await getTokenSnapshot(deps.fetchImpl, deps.solanaRpcUrl, mint);
      if (snapshot.status === "ok") solanaCache.set(mint, { at: Date.now(), ttl: 300_000, snapshot });
      else if (snapshot.status === "partial") solanaCache.set(mint, { at: Date.now(), ttl: 60_000, snapshot });
      return snapshot;
    }
  };
  let cache = { at: 0, payload: null };

  async function watchlistPayload(force = false) {
    const now = Date.now();
    if (!force && cache.payload && now - cache.at < CACHE_TTL_MS) return cache.payload;
    const tokens = [];
    for (const t of DEFAULT_WATCHLIST) {
      // Sequential enrichment keeps public-RPC bursts low.
      tokens.push(await enrichToken(t, deps));
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
    tokens.sort((a, b) => (b.scoring.anomalyScore ?? -1) - (a.scoring.anomalyScore ?? -1));
    const payload = {
      generatedAt: new Date(now).toISOString(),
      dataMode: deps.coingeckoApiKey ? "live-coingecko" : "demo",
      attribution: "Data by Coingecko API",
      solanaRpcUrl: deps.solanaRpcUrl,
      tokens
    };
    cache = { at: now, payload };
    return payload;
  }

  const server = httpCreateServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const pathname = url.pathname;

      if (STATIC[pathname]) {
        const { file, type } = STATIC[pathname];
        const content = await readFile(path.join(PUBLIC_DIR, file));
        res.writeHead(200, { "content-type": type });
        res.end(content);
        return;
      }

      if (pathname === "/api/health") {
        sendJson(res, 200, {
          ok: true,
          service: "long-tail-agent",
          dataMode: deps.coingeckoApiKey ? "live-coingecko" : "demo",
          coingeckoConfigured: Boolean(deps.coingeckoApiKey),
          solanaRpcUrl: deps.solanaRpcUrl,
          attribution: "Data by Coingecko API"
        });
        return;
      }

      if (pathname === "/api/watchlist") {
        sendJson(res, 200, await watchlistPayload(url.searchParams.get("refresh") === "1"));
        return;
      }

      if (pathname.startsWith("/api/token/")) {
        const mint = decodeURIComponent(pathname.slice("/api/token/".length));
        if (!isValidMint(mint)) {
          sendJson(res, 400, { error: "Invalid Solana mint address" });
          return;
        }
        const token = await enrichToken({ mint }, deps);
        sendJson(res, 200, { generatedAt: new Date().toISOString(), attribution: "Data by Coingecko API", token });
        return;
      }

      if (pathname === "/api/analyze") {
        const mint = (url.searchParams.get("mint") || "").trim();
        if (!isValidMint(mint)) {
          sendJson(res, 400, { error: "Provide a valid Solana mint via ?mint=" });
          return;
        }
        const token = await enrichToken(
          {
            mint,
            symbol: url.searchParams.get("symbol") || undefined,
            name: url.searchParams.get("name") || undefined
          },
          deps
        );
        sendJson(res, 200, { generatedAt: new Date().toISOString(), attribution: "Data by Coingecko API", token });
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      sendJson(res, 500, { error: String(err && err.message ? err.message : err) });
    }
  });

  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 4173);
  const server = createServer();
  server.listen(port, () => {
    const mode = process.env.COINGECKO_API_KEY ? "live CoinGecko" : "demo data (no COINGECKO_API_KEY)";
    console.log(`Long Tail Agent running at http://localhost:${port} [${mode}]`);
  });
}
