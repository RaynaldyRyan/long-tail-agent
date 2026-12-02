# Long Tail Agent

An AI monitoring agent for Solana long-tail tokens, built for the **Long Tail** hackathon (Superteam x CoinGecko API), **AI agents** track.

The agent watches a list of Solana tokens, ingests CoinGecko onchain market data, reads live Solana holder data over JSON-RPC, scores each token for anomaly and risk, and writes a short brief explaining what changed, why it matters, and what to watch next.

## Run it

Requirements: Node.js 18+ (no npm dependencies to install).

```bash
node server.js
# open http://localhost:4173
```

Optional environment (copy `.env.example` to `.env` or export variables):

| Variable | Purpose |
| --- | --- |
| `COINGECKO_API_KEY` | CoinGecko Pro API key. When set, the app uses live CoinGecko onchain endpoints. When empty, it runs in clearly labeled demo mode. |
| `SOLANA_RPC_URL` | Read-only Solana JSON-RPC endpoint. Defaults to `https://api.mainnet-beta.solana.com`. |
| `PORT` | Local port. Defaults to `4173`. |

Example with live data:

```bash
COINGECKO_API_KEY=your_key node server.js
```

Never commit a real API key. `.env` is git-ignored.

## What it does

Core loop per token:

1. **Watchlist** — five default Solana mints (BONK, WIF, JUP, PYTH, USDC), plus any mint added through the analyze form.
2. **Ingest** — CoinGecko onchain token + top-pool data: price, 24h change, 24h volume, pool liquidity, market cap. Market data integration: **Data by Coingecko API**.
3. **Solana read** — read-only JSON-RPC `getAccountInfo` (parsed mint: supply, decimals, authorities) and `getTokenLargestAccounts` for the mint, shown in the product (supply, largest accounts, top-10 holder share). Largest-holder reads are best-effort because the public RPC rate-limits that method; supply stays verified either way.
4. **Score** — deterministic anomaly score (volatility, volume pressure, holder concentration) and risk score (liquidity depth, concentration, volatility), with named signals such as `PRICE_SPIKE`, `VOLUME_PRESSURE`, `THIN_LIQUIDITY`, and `CONCENTRATED_HOLDERS`.
5. **Brief** — the agent turns the scores into a headline, a plain-language summary, watchouts, and a suggested action (alert, watch, or no action).

## Architecture

```
public/          Vanilla HTML/CSS/JS dashboard (no build step)
server.js        Dependency-free Node HTTP server + JSON API
lib/coingecko.js CoinGecko Pro onchain client (x-cg-pro-api-key)
lib/solana.js    Read-only Solana JSON-RPC client
lib/scoring.js   Anomaly/risk scoring + holder concentration
lib/monitor.js   Enrichment pipeline + agent brief generation
lib/demoData.js  Default watchlist + labeled demo market figures
test/            Unit + smoke checks (npm test)
scripts/         Playwright screenshot helper
```

API endpoints:

- `GET /api/health` — mode and configuration status
- `GET /api/watchlist` — enriched, scored watchlist (30s cache, `?refresh=1` to bypass)
- `GET /api/token/:mint` — full detail for one mint
- `GET /api/analyze?mint=...` — analyze any Solana mint

## Demo mode vs live mode

- **Live mode** (`COINGECKO_API_KEY` set): market figures come from CoinGecko Pro onchain endpoints (`/onchain/networks/solana/tokens/:mint` and its pools). Solana holder data always comes from live RPC.
- **Demo mode** (no key): market figures are sample data and the UI shows a demo banner and per-token mode labels, so the demo still runs end to end. Solana RPC reads remain live.

Every screen that shows market data carries the attribution **Data by Coingecko API**.

## Tests

```bash
npm test
```

Runs scoring unit checks (concentration math, spike/thin-liquidity scoring, stable-token scoring) and a server smoke check against a stubbed Solana RPC (home page, health, watchlist, token detail, invalid-mint handling).

## Screenshots

`screenshots/dashboard.png` shows the running dashboard and `screenshots/token-detail.png` shows an agent brief. Regenerate with the server running:

```bash
python scripts/screenshot.py
```

## Track fit

AI agents track: an agent that monitors live CoinGecko data, decides what is unusual, and acts by producing prioritized alerts and briefs — on a working Solana product (live mint supply and holder reads), not a reskin of a starter recipe.

## Limitations

- Briefs are rule-based and deterministic; no paid LLM is used.
- Holder concentration uses the largest-accounts RPC sample, not a full holder census.
- Live CoinGecko data needs a builder API key (free Analyst plan for registered hackathon builders); account registration, key claim, submission, and any payout KYC are handled by the human entrant.
