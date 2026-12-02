// Default watchlist. Demo market figures are sample data used only when no
// COINGECKO_API_KEY is configured; the UI labels them as demo data.
export const DEFAULT_WATCHLIST = [
  {
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    symbol: "BONK",
    name: "Bonk",
    demo: {
      priceUsd: 0.0000214,
      change24h: 18.6,
      volume24hUsd: 48200000,
      liquidityUsd: 21400000,
      marketCapUsd: 1680000000,
      sparkline: [100, 102, 101, 104, 103, 108, 112, 111, 116, 119]
    }
  },
  {
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    symbol: "WIF",
    name: "dogwifhat",
    demo: {
      priceUsd: 0.62,
      change24h: -16.2,
      volume24hUsd: 31500000,
      liquidityUsd: 9800000,
      marketCapUsd: 618000000,
      sparkline: [100, 98, 99, 95, 94, 90, 88, 86, 85, 84]
    }
  },
  {
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    symbol: "JUP",
    name: "Jupiter",
    demo: {
      priceUsd: 0.41,
      change24h: 4.8,
      volume24hUsd: 22600000,
      liquidityUsd: 35100000,
      marketCapUsd: 1350000000,
      sparkline: [100, 101, 100, 102, 103, 102, 104, 104, 105, 105]
    }
  },
  {
    mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
    symbol: "PYTH",
    name: "Pyth Network",
    demo: {
      priceUsd: 0.083,
      change24h: 27.4,
      volume24hUsd: 19800000,
      liquidityUsd: 4200000,
      marketCapUsd: 512000000,
      sparkline: [100, 103, 102, 107, 111, 110, 118, 122, 125, 127]
    }
  },
  {
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    symbol: "USDC",
    name: "USD Coin",
    demo: {
      priceUsd: 1.0,
      change24h: 0.01,
      volume24hUsd: 920000000,
      liquidityUsd: 480000000,
      marketCapUsd: 41000000000,
      sparkline: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100]
    }
  }
];

export function findWatchlistToken(mint) {
  return DEFAULT_WATCHLIST.find((t) => t.mint === mint) || null;
}
