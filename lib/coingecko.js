// CoinGecko Pro API onchain (GeckoTerminal) integration.
// Requires COINGECKO_API_KEY. The key is read from the environment only and
// is never stored in this repository.
import { num } from "./scoring.js";

export const COINGECKO_BASE = "https://pro-api.coingecko.com/api/v3/onchain";
export const NETWORK = "solana";

async function cgGet(fetchImpl, apiKey, path) {
  const res = await fetchImpl(`${COINGECKO_BASE}${path}`, {
    headers: {
      accept: "application/json",
      "x-cg-pro-api-key": apiKey
    }
  });
  if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status} for ${path}`);
  return res.json();
}

function pickTopPool(poolsBody) {
  const pools = poolsBody && Array.isArray(poolsBody.data) ? poolsBody.data : [];
  let best = null;
  for (const pool of pools) {
    const attrs = pool.attributes || {};
    const reserve = num(attrs.reserve_in_usd);
    if (!best || (reserve !== null && reserve > (best.reserve ?? -1))) {
      best = { pool, reserve };
    }
  }
  return best ? best.pool : null;
}

export async function fetchTokenMarket(fetchImpl, apiKey, mint) {
  const [tokenBody, poolsBody] = await Promise.all([
    cgGet(fetchImpl, apiKey, `/networks/${NETWORK}/tokens/${mint}`),
    cgGet(fetchImpl, apiKey, `/networks/${NETWORK}/tokens/${mint}/pools?page=1`)
  ]);

  const tokenAttrs = (tokenBody && tokenBody.data && tokenBody.data.attributes) || {};
  const topPool = pickTopPool(poolsBody);
  const poolAttrs = topPool ? topPool.attributes || {} : {};

  const priceUsd = num(poolAttrs.base_token_price_usd) ?? num(tokenAttrs.price_usd);
  const change24h =
    poolAttrs.price_change_percentage && typeof poolAttrs.price_change_percentage === "object"
      ? num(poolAttrs.price_change_percentage.h24)
      : null;
  const volume24hUsd =
    (poolAttrs.volume_usd && typeof poolAttrs.volume_usd === "object"
      ? num(poolAttrs.volume_usd.h24)
      : null) ??
    (tokenAttrs.volume_usd && typeof tokenAttrs.volume_usd === "object"
      ? num(tokenAttrs.volume_usd.h24)
      : null);
  const liquidityUsd = num(poolAttrs.reserve_in_usd) ?? num(tokenAttrs.total_reserve_in_usd);

  return {
    status: "ok",
    source: "coingecko-pro",
    name: tokenAttrs.name || null,
    symbol: tokenAttrs.symbol || null,
    priceUsd,
    change24h,
    volume24hUsd,
    liquidityUsd,
    marketCapUsd: num(tokenAttrs.market_cap_usd),
    pool: topPool
      ? {
          name: poolAttrs.name || null,
          address: poolAttrs.address || null,
          dex:
            topPool.relationships && topPool.relationships.dex && topPool.relationships.dex.data
              ? topPool.relationships.dex.data.id
              : null
        }
      : null
  };
}
