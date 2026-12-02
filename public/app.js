const cardsEl = document.getElementById("cards");
const summaryEl = document.getElementById("summary");
const detailEl = document.getElementById("detail");
const modeBadge = document.getElementById("modeBadge");
const modeBanner = document.getElementById("modeBanner");
const refreshBtn = document.getElementById("refreshBtn");
const analyzeForm = document.getElementById("analyzeForm");
const mintInput = document.getElementById("mintInput");
const analyzeError = document.getElementById("analyzeError");

let selectedMint = null;

function fmtUsd(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "n/a";
  const v = Number(n);
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  if (v < 0.01) return `$${v.toFixed(8).replace(/0+$/, "").replace(/\.$/, "")}`;
  return `$${v.toFixed(4)}`;
}

function fmtPct(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "n/a";
  const v = Number(n);
  return `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
}

function fmtNum(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "n/a";
  return Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function sparkline(points) {
  if (!Array.isArray(points) || points.length < 2) return "";
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const coords = points
    .map((p, i) => `${(i / (points.length - 1)) * 100},${28 - ((p - min) / range) * 24}`)
    .join(" ");
  return `<svg class="spark" viewBox="0 0 100 30" width="100%" height="30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${coords}" fill="none" stroke="var(--accent)" stroke-width="2" /></svg>`;
}

function bar(label, value, cls = "") {
  const v = value === null || value === undefined ? 0 : Math.max(0, Math.min(100, value));
  return `<div class="bar-row"><span>${label}</span><div class="bar ${cls}"><span style="width:${v}%"></span></div><strong>${value ?? "n/a"}</strong></div>`;
}

function decisionFor(t) {
  const a = t.scoring.anomalyScore;
  if (a !== null && a >= 70) return "Alert";
  if (a !== null && a >= 40) return "Watch";
  return "No action";
}

function renderSummary(tokens, generatedAt) {
  const high = tokens.filter((t) => (t.scoring.anomalyScore ?? 0) >= 70).length;
  const avgRisk = tokens.length
    ? Math.round(tokens.reduce((s, t) => s + (t.scoring.riskScore ?? 0), 0) / tokens.length)
    : 0;
  const updated = generatedAt ? new Date(generatedAt).toLocaleTimeString("en-GB") : "—";
  summaryEl.innerHTML = `
    <div class="stat"><span class="label">Tokens watched</span><div class="value">${tokens.length}</div></div>
    <div class="stat"><span class="label">High anomaly</span><div class="value">${high}</div></div>
    <div class="stat"><span class="label">Average risk</span><div class="value">${avgRisk}</div></div>
    <div class="stat"><span class="label">Top mover</span><div class="value">${tokens[0] ? tokens[0].symbol : "—"}</div></div>
    <div class="stat"><span class="label">Updated</span><div class="value small">${updated}</div><div class="attribution">Data by Coingecko API</div></div>`;
}

function renderCards(tokens) {
  if (!tokens.length) {
    cardsEl.innerHTML = `<div class="empty"><strong>No tokens to show yet.</strong><p>The watchlist came back empty. Refresh, or analyze a Solana mint to start.</p><button type="button" id="emptyRetry">Refresh watchlist</button></div>`;
    const retry = document.getElementById("emptyRetry");
    if (retry) retry.addEventListener("click", () => loadWatchlist(true).catch(showLoadError));
    return;
  }
  cardsEl.innerHTML = tokens
    .map((t) => {
      const change = t.market ? t.market.change24h : null;
      const changeCls = change !== null && change < 0 ? "down" : "up";
      const tags = t.scoring.signals
        .map((s) => `<span class="tag ${s.severity}">${s.label}</span>`)
        .join("");
      const top10 = t.scoring.concentration ? `${(t.scoring.concentration.top10Share * 100).toFixed(0)}%` : "n/a";
      return `
      <button type="button" class="card ${t.mint === selectedMint ? "selected" : ""}" data-mint="${t.mint}">
        <div class="card-top">
          <div><div class="symbol">${t.symbol}</div><div class="name">${t.name}</div></div>
          <div class="price"><div>${fmtUsd(t.market ? t.market.priceUsd : null)}</div><div class="change ${changeCls}">${fmtPct(change)} 24h</div></div>
        </div>
        ${sparkline(t.market ? t.market.sparkline : null)}
        <div class="metrics">
          <div><span class="k">Volume 24h</span>${fmtUsd(t.market ? t.market.volume24hUsd : null)}</div>
          <div><span class="k">Liquidity</span>${fmtUsd(t.market ? t.market.liquidityUsd : null)}</div>
          <div><span class="k">Top 10 holders</span>${top10}</div>
          <div><span class="k">Mode</span>${t.dataMode}</div>
        </div>
        <div class="bars">
          ${bar("Anomaly", t.scoring.anomalyScore)}
          ${bar("Risk", t.scoring.riskScore, "risk")}
        </div>
        <div class="tags"><span class="tag decision">${decisionFor(t)}</span>${tags}</div>
      </button>`;
    })
    .join("");

  cardsEl.querySelectorAll(".card").forEach((card) => {
    card.addEventListener("click", () => loadDetail(card.dataset.mint));
  });
}

function renderDetail(t) {
  selectedMint = t.mint;
  document.querySelectorAll(".card").forEach((c) => c.classList.toggle("selected", c.dataset.mint === t.mint));
  const solanaOk = t.solana && t.solana.status !== "error";
  const hasHolders = solanaOk && Array.isArray(t.solana.largestAccounts) && t.solana.largestAccounts.length > 0;
  const holders = hasHolders
    ? t.solana.largestAccounts
        .slice(0, 10)
        .map(
          (a) => `<tr><td>${a.address}</td><td>${fmtNum(a.uiAmount)}</td><td>${a.shareOfSupply === null ? "n/a" : `${(a.shareOfSupply * 100).toFixed(2)}%`}</td></tr>`
        )
        .join("")
    : "";
  const c = t.scoring.components || {};
  const signalRows = (t.scoring.signals || [])
    .map((s) => `<li><strong>${s.label}:</strong> ${s.detail}</li>`)
    .join("");
  detailEl.innerHTML = `
    <h3>${t.brief.headline}</h3>
    <p class="decision-line">Agent decision: <strong>${decisionFor(t)}</strong> · ${t.symbol} · ${t.dataMode}</p>
    <p>${t.brief.summary}</p>
    <div class="bars">
      ${bar("Anomaly", t.scoring.anomalyScore)}
      ${bar("Risk", t.scoring.riskScore, "risk")}
    </div>
    <h3>Why this score</h3>
    <div class="bars">
      ${bar("Volatility", c.volatility)}
      ${bar("Vol pressure", c.volumePressure)}
      ${bar("Liquidity risk", c.liquidityRisk, "risk")}
      ${bar("Concentration", c.concentration, "risk")}
    </div>
    <p class="muted">Volume / liquidity: ${c.volumeLiquidityRatio === null || c.volumeLiquidityRatio === undefined ? "n/a" : `${c.volumeLiquidityRatio}x`} · Data by Coingecko API</p>
    ${signalRows ? `<ul class="watchouts">${signalRows}</ul>` : `<p class="muted">No named signals fired for this token in the current window.</p>`}
    <h3>Watchouts</h3>
    <ul class="watchouts">${t.brief.watchouts.map((w) => `<li>${w}</li>`).join("")}</ul>
    <p class="action"><strong>Agent action:</strong> ${t.brief.action}</p>
    <h3>Solana snapshot</h3>
    ${
      solanaOk
        ? `<p>Supply: ${fmtNum(t.solana.supply.uiAmount)} (decimals ${t.solana.supply.decimals}) · Mint authority: ${t.solana.supply.mintAuthority ?? "none"} · Slot ${t.solana.slot ?? "n/a"}</p>
           ${
             hasHolders
               ? `<table><thead><tr><th>Largest account</th><th>Amount</th><th>Share</th></tr></thead><tbody>${holders}</tbody></table>`
               : `<p>Largest-holder data is temporarily unavailable from the public RPC${t.solana.largestError ? ` (${t.solana.largestError})` : ""}. Supply above is verified on-chain.</p>`
           }`
        : `<p>Solana RPC snapshot unavailable: ${t.solana && t.solana.error ? t.solana.error : "unknown error"}</p>`
    }
    <h3>Market source</h3>
    <p>${t.dataMode === "live-coingecko" ? "Live CoinGecko onchain data." : "Demo market data (sample figures) until a CoinGecko API key is configured."} Data by Coingecko API.</p>
    ${t.marketError ? `<p class="error">CoinGecko fetch note: ${t.marketError}</p>` : ""}
  `;
}

async function loadDetail(mint) {
  detailEl.innerHTML = `<div class="empty"><strong>Loading brief…</strong><p>Scoring market and Solana holder data for this mint.</p></div>`;
  try {
    const res = await fetch(`/api/token/${encodeURIComponent(mint)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to load token");
    renderDetail(body.token);
  } catch (err) {
    detailEl.innerHTML = `<div class="empty error-box"><strong>Could not load this brief.</strong><p>${err.message}</p><button type="button" id="detailRetry">Try again</button></div>`;
    const retry = document.getElementById("detailRetry");
    if (retry) retry.addEventListener("click", () => loadDetail(mint));
  }
}

function showLoadError(err) {
  modeBadge.textContent = "Error";
  cardsEl.innerHTML = `<div class="empty error-box"><strong>Watchlist failed to load.</strong><p>${err.message}</p><button type="button" id="loadRetry">Retry</button></div>`;
  const retry = document.getElementById("loadRetry");
  if (retry) retry.addEventListener("click", () => loadWatchlist(true).catch(showLoadError));
}

async function loadWatchlist(force = false) {
  modeBadge.textContent = "Loading…";
  const res = await fetch(`/api/watchlist${force ? "?refresh=1" : ""}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || "Failed to load watchlist");
  const isDemo = body.dataMode !== "live-coingecko";
  modeBadge.textContent = isDemo ? "Demo data" : "Live CoinGecko";
  modeBanner.hidden = !isDemo;
  modeBanner.textContent = isDemo
    ? "Demo mode: market figures are sample data. Add COINGECKO_API_KEY for live CoinGecko onchain data. Solana supply is read live via RPC; holder data appears when the RPC allows it."
    : "";
  renderSummary(body.tokens, body.generatedAt);
  renderCards(body.tokens);
  if (body.tokens[0]) renderDetail(body.tokens[0]);
  else detailEl.innerHTML = `<div class="empty"><strong>No brief yet.</strong><p>Refresh the watchlist or analyze a mint to generate the first brief.</p></div>`;
}

refreshBtn.addEventListener("click", () => loadWatchlist(true).catch(showLoadError));

analyzeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  analyzeError.textContent = "";
  const mint = mintInput.value.trim();
  try {
    const res = await fetch(`/api/analyze?mint=${encodeURIComponent(mint)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Analyze failed");
    renderDetail(body.token);
  } catch (err) {
    analyzeError.textContent = err.message;
  }
});

loadWatchlist().catch(showLoadError);
