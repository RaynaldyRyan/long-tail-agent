// Deterministic anomaly + risk scoring for the monitoring agent.
// Scores are 0-100. Higher anomaly = more unusual market behaviour;
// higher risk = thinner liquidity, more concentrated holders, bigger swings.

export function clamp(n, min = 0, max = 100) {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function num(v) {
  const n = typeof v === "number" ? v : Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export function concentrationFromLargestAccounts(largestAccounts, supplyUiAmount) {
  if (!Array.isArray(largestAccounts) || !Number.isFinite(supplyUiAmount) || supplyUiAmount <= 0) {
    return null;
  }
  const amounts = largestAccounts
    .map((a) => num(a.uiAmount))
    .filter((n) => n !== null && n >= 0)
    .sort((a, b) => b - a);
  if (amounts.length === 0) return null;
  const top1 = amounts[0] / supplyUiAmount;
  const top10 = amounts.slice(0, 10).reduce((s, n) => s + n, 0) / supplyUiAmount;
  return {
    top1Share: clamp(top1, 0, 1),
    top10Share: clamp(top10, 0, 1),
    sampledAccounts: amounts.length
  };
}

function liquidityRiskScore(liquidityUsd) {
  const liq = num(liquidityUsd);
  if (liq === null) return null;
  if (liq >= 5_000_000) return 8;
  if (liq >= 1_000_000) return 25;
  if (liq >= 250_000) return 45;
  if (liq >= 50_000) return 65;
  if (liq >= 10_000) return 82;
  return 95;
}

function weighted(parts) {
  const usable = parts.filter((p) => p.value !== null && p.value !== undefined);
  if (usable.length === 0) return null;
  const totalWeight = usable.reduce((s, p) => s + p.weight, 0);
  return clamp(usable.reduce((s, p) => s + p.value * p.weight, 0) / totalWeight);
}

export function scoreToken({ market = null, solana = null } = {}) {
  const change24h = market ? num(market.change24h) : null;
  const volume24hUsd = market ? num(market.volume24hUsd) : null;
  const liquidityUsd = market ? num(market.liquidityUsd) : null;

  const volatility = change24h === null ? null : clamp(Math.abs(change24h) * 2.2);

  let volumePressure = null;
  let volumeLiquidityRatio = null;
  if (volume24hUsd !== null && liquidityUsd !== null && liquidityUsd > 0) {
    volumeLiquidityRatio = volume24hUsd / liquidityUsd;
    volumePressure = clamp(volumeLiquidityRatio * 45);
  } else if (volume24hUsd !== null) {
    volumePressure = clamp(Math.log10(Math.max(volume24hUsd, 1)) * 10);
  }

  const liqRisk = liquidityRiskScore(liquidityUsd);

  let concentration = null;
  let concentrationScore = null;
  if (solana && Array.isArray(solana.largestAccounts) && solana.largestAccounts.length > 0) {
    concentration = concentrationFromLargestAccounts(
      solana.largestAccounts,
      solana.supply ? num(solana.supply.uiAmount) : null
    );
    if (concentration) concentrationScore = clamp(concentration.top10Share * 130);
  }

  const anomalyScore = weighted([
    { value: volatility, weight: 0.45 },
    { value: volumePressure, weight: 0.35 },
    { value: concentrationScore, weight: 0.2 }
  ]);

  const riskScore = weighted([
    { value: liqRisk, weight: 0.4 },
    { value: concentrationScore, weight: 0.35 },
    { value: volatility, weight: 0.25 }
  ]);

  const signals = [];
  if (change24h !== null && change24h >= 15) {
    signals.push({ code: "PRICE_SPIKE", label: "Price spike", severity: "high", detail: `Up ${change24h.toFixed(1)}% in 24h.` });
  }
  if (change24h !== null && change24h <= -15) {
    signals.push({ code: "PRICE_DROP", label: "Sharp drop", severity: "high", detail: `Down ${Math.abs(change24h).toFixed(1)}% in 24h.` });
  }
  if (volumeLiquidityRatio !== null && volumeLiquidityRatio >= 1.5) {
    signals.push({ code: "VOLUME_PRESSURE", label: "Volume pressure", severity: "medium", detail: `24h volume is ${volumeLiquidityRatio.toFixed(1)}x pool liquidity.` });
  }
  if (liquidityUsd !== null && liquidityUsd < 100_000) {
    signals.push({ code: "THIN_LIQUIDITY", label: "Thin liquidity", severity: "high", detail: "Pool liquidity is under $100k; exits can move price hard." });
  }
  if (concentration && concentration.top10Share >= 0.4) {
    signals.push({ code: "CONCENTRATED_HOLDERS", label: "Concentrated holders", severity: "medium", detail: `Top 10 accounts hold ${(concentration.top10Share * 100).toFixed(0)}% of supply.` });
  }
  if (anomalyScore !== null && anomalyScore < 25 && signals.length === 0) {
    signals.push({ code: "STABLE", label: "Stable", severity: "low", detail: "No unusual move detected in the current window." });
  }

  return {
    anomalyScore: anomalyScore === null ? null : Math.round(anomalyScore),
    riskScore: riskScore === null ? null : Math.round(riskScore),
    components: {
      volatility: volatility === null ? null : Math.round(volatility),
      volumePressure: volumePressure === null ? null : Math.round(volumePressure),
      liquidityRisk: liqRisk,
      concentration: concentrationScore === null ? null : Math.round(concentrationScore),
      volumeLiquidityRatio: volumeLiquidityRatio === null ? null : Number(volumeLiquidityRatio.toFixed(2))
    },
    concentration,
    signals
  };
}
