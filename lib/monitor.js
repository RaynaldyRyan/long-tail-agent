// Monitoring agent core: enrich a token with market + Solana data,
// score it, and produce a short agent brief explaining the situation.
import { fetchTokenMarket } from "./coingecko.js";
import { getTokenSnapshot } from "./solana.js";
import { scoreToken } from "./scoring.js";
import { findWatchlistToken } from "./demoData.js";

function fmtPct(n) {
  if (n === null || n === undefined) return "n/a";
  return `${n >= 0 ? "+" : ""}${Number(n).toFixed(1)}%`;
}

function fmtUsd(n) {
  if (n === null || n === undefined) return "n/a";
  const v = Number(n);
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(2)}`;
}

export function buildBrief({ symbol, market, solana, scoring }) {
  const watchouts = [];
  const parts = [];
  const anomaly = scoring.anomalyScore;
  const risk = scoring.riskScore;

  let headline;
  if (anomaly !== null && anomaly >= 70) headline = `${symbol} is moving unusually`;
  else if (anomaly !== null && anomaly >= 40) headline = `${symbol} shows elevated activity`;
  else headline = `${symbol} looks calm`;

  if (market) {
    parts.push(
      `${symbol} is ${fmtPct(market.change24h)} in 24h with ${fmtUsd(market.volume24hUsd)} volume against ${fmtUsd(market.liquidityUsd)} pool liquidity.`
    );
    const ratio = scoring.components.volumeLiquidityRatio;
    if (ratio !== null && ratio >= 1.5) {
      parts.push(`Volume is ${ratio}x liquidity, so order flow is heavy relative to pool depth and moves can overshoot.`);
    }
    if (market.liquidityUsd !== null && market.liquidityUsd < 100_000) {
      watchouts.push("Thin liquidity: a single large sell can gap the price down.");
    }
  } else {
    parts.push("Live market data is unavailable for this mint in the current mode.");
  }

  if (solana && solana.status !== "error" && scoring.concentration) {
    const pct = (scoring.concentration.top10Share * 100).toFixed(0);
    parts.push(`On Solana, the top 10 token accounts hold ${pct}% of supply.`);
    if (scoring.concentration.top10Share >= 0.4) {
      watchouts.push("Holder concentration is high; whale wallets can reverse the move quickly.");
    }
  } else if (solana && solana.status === "partial") {
    parts.push("Solana mint supply is verified on-chain; holder concentration is temporarily unavailable from the public RPC.");
    watchouts.push("Holder concentration could not be verified in this snapshot (public RPC limit).");
  } else if (solana && solana.status === "error") {
    watchouts.push("Solana RPC snapshot failed, so holder concentration could not be verified.");
  }

  if (risk !== null && risk >= 70) watchouts.push("Overall risk score is high; treat any position as speculative.");
  if (watchouts.length === 0) watchouts.push("No structural red flags in this snapshot; keep monitoring for volume changes.");

  const action =
    anomaly !== null && anomaly >= 70
      ? "Alert: investigate before acting; check pool depth and recent large holders."
      : anomaly !== null && anomaly >= 40
        ? "Watch closely; re-check in the next cycle."
        : "No action; keep on watchlist.";

  return { headline, summary: parts.join(" "), watchouts, action };
}

export async function enrichToken(token, deps) {
  const { fetchImpl, coingeckoApiKey, solanaRpcUrl } = deps;
  const known = findWatchlistToken(token.mint);
  const symbol = token.symbol || (known && known.symbol) || token.mint.slice(0, 4).toUpperCase();
  const name = token.name || (known && known.name) || "Unknown token";

  let market = null;
  let marketError = null;
  let dataMode = "demo";
  if (coingeckoApiKey) {
    try {
      market = await fetchTokenMarket(fetchImpl, coingeckoApiKey, token.mint);
      dataMode = "live-coingecko";
    } catch (err) {
      marketError = String(err && err.message ? err.message : err);
    }
  }
  if (!market) {
    const demo = token.demo || (known && known.demo) || null;
    if (demo) {
      market = { status: "demo", source: "demo", ...demo };
      dataMode = coingeckoApiKey ? "demo-fallback" : "demo";
    }
  }

  const solana = deps.solanaSnapshot
    ? await deps.solanaSnapshot(token.mint)
    : await getTokenSnapshot(fetchImpl, solanaRpcUrl, token.mint);
  const scoring = scoreToken({ market, solana });
  const brief = buildBrief({ symbol, market, solana, scoring });

  return {
    mint: token.mint,
    symbol,
    name,
    dataMode,
    market,
    marketError,
    solana,
    scoring,
    brief
  };
}
