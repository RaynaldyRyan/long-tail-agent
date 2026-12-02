// Smoke + unit checks. Run: npm test
import assert from "node:assert/strict";
import { scoreToken, concentrationFromLargestAccounts } from "../lib/scoring.js";
import { createServer } from "../server.js";

// --- Unit: concentration math ---
const conc = concentrationFromLargestAccounts(
  [{ uiAmount: 40 }, { uiAmount: 30 }, { uiAmount: 10 }, { uiAmount: 5 }],
  100
);
assert.equal(conc.top1Share, 0.4);
assert.equal(conc.top10Share, 0.85);

// --- Unit: spiky thin token scores high anomaly + risk ---
const spiky = scoreToken({
  market: { change24h: 42, volume24hUsd: 2_000_000, liquidityUsd: 80_000 },
  solana: {
    status: "ok",
    supply: { uiAmount: 100 },
    largestAccounts: [{ uiAmount: 35 }, { uiAmount: 20 }, { uiAmount: 10 }]
  }
});
assert.ok(spiky.anomalyScore >= 70, `expected high anomaly, got ${spiky.anomalyScore}`);
assert.ok(spiky.riskScore >= 60, `expected high risk, got ${spiky.riskScore}`);
assert.ok(spiky.signals.some((s) => s.code === "PRICE_SPIKE"));
assert.ok(spiky.signals.some((s) => s.code === "THIN_LIQUIDITY"));

// --- Unit: stable token scores low ---
const stable = scoreToken({
  market: { change24h: 0.2, volume24hUsd: 5_000_000, liquidityUsd: 50_000_000 },
  solana: {
    status: "ok",
    supply: { uiAmount: 1000 },
    largestAccounts: [{ uiAmount: 20 }, { uiAmount: 15 }, { uiAmount: 10 }]
  }
});
assert.ok(stable.anomalyScore < 25, `expected low anomaly, got ${stable.anomalyScore}`);
assert.ok(stable.signals.some((s) => s.code === "STABLE"));

// --- Smoke: server endpoints with stubbed Solana RPC, demo market mode ---
function fakeFetch(url, options = {}) {
  const call = JSON.parse(options.body || "{}");
  if (call.method === "getAccountInfo") {
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({
        jsonrpc: "2.0",
        id: call.id,
        result: {
          context: { slot: 123 },
          value: {
            data: {
              parsed: {
                info: { decimals: 6, supply: "1000000000", mintAuthority: null, freezeAuthority: null, isInitialized: true },
                type: "mint"
              }
            }
          }
        }
      })
    });
  }
  if (call.method === "getTokenLargestAccounts") {
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({
        jsonrpc: "2.0",
        id: call.id,
        result: {
          value: [
            { address: "Acct1111111111111111111111111111111111111", amount: "200000", decimals: 6, uiAmount: 200 },
            { address: "Acct2222222222222222222222222222222222222", amount: "100000", decimals: 6, uiAmount: 100 }
          ]
        }
      })
    });
  }
  return Promise.resolve({
    ok: true,
    status: 200,
    json: async () => ({ jsonrpc: "2.0", id: call.id, error: { code: -32601, message: "method not found" } })
  });
}

const server = createServer({ fetchImpl: fakeFetch, coingeckoApiKey: "", solanaRpcUrl: "http://rpc.test" });
await new Promise((resolve) => server.listen(0, resolve));
const base = `http://127.0.0.1:${server.address().port}`;

try {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.ok(html.includes("Long Tail Agent"));
  assert.ok(html.includes("Data by Coingecko API"));
  assert.ok(html.includes("Agent loop"));
  assert.ok(html.includes("Watch") && html.includes("Score") && html.includes("Brief") && html.includes("Act"));

  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.dataMode, "demo");

  const watchlist = await (await fetch(`${base}/api/watchlist`)).json();
  assert.equal(watchlist.attribution, "Data by Coingecko API");
  assert.ok(Array.isArray(watchlist.tokens) && watchlist.tokens.length >= 5);
  const first = watchlist.tokens[0];
  assert.ok(first.scoring.anomalyScore !== null);
  assert.ok(first.scoring.components && "volatility" in first.scoring.components);
  assert.ok(first.brief.headline.length > 0);
  assert.ok(first.brief.action.length > 0);
  assert.equal(first.solana.status, "ok");
  assert.equal(first.solana.supply.uiAmount, 1000);
  assert.ok(first.scoring.concentration.top10Share > 0);

  const detail = await (await fetch(`${base}/api/token/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`)).json();
  assert.equal(detail.token.symbol, "BONK");
  assert.ok(detail.token.brief.watchouts.length >= 1);

  const bad = await fetch(`${base}/api/token/not-a-mint`);
  assert.equal(bad.status, 400);

  console.log("PASS: scoring unit checks + server smoke checks");
} finally {
  await new Promise((resolve) => server.close(resolve));
}
