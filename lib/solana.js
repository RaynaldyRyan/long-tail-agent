// Read-only Solana JSON-RPC helpers. No signing, no transactions.
//
// Supply comes from the parsed mint account (getAccountInfo), which the
// public RPC serves reliably. Largest-holder data (getTokenLargestAccounts)
// is best-effort: the public endpoint rate-limits that method hard, so a
// snapshot can be "partial" (supply verified, holders unavailable). Point
// SOLANA_RPC_URL at a dedicated endpoint to lift that limit.
import { num } from "./scoring.js";

export const DEFAULT_RPC_URL = "https://api.mainnet-beta.solana.com";

export function isValidMint(mint) {
  return typeof mint === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint.trim());
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function rpcCall(fetchImpl, rpcUrl, method, params, maxRetries = 2) {
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const res = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
    });
    const body = await res.json().catch(() => null);
    const rateLimited = res.status === 429 || (body && body.error && body.error.code === 429);
    if (rateLimited && attempt < maxRetries) {
      await sleep(1000 * 3 ** attempt);
      continue;
    }
    if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
    if (body && body.error) throw new Error(`Solana RPC ${method}: ${body.error.message || "error"}`);
    return body ? body.result : null;
  }
  throw new Error(`Solana RPC ${method}: rate limited`);
}

export async function getTokenSnapshot(fetchImpl, rpcUrl, mint) {
  try {
    const accountResult = await rpcCall(fetchImpl, rpcUrl, "getAccountInfo", [
      mint,
      { encoding: "jsonParsed" }
    ]);
    const info =
      accountResult && accountResult.value && accountResult.value.data && accountResult.value.data.parsed
        ? accountResult.value.data.parsed.info || {}
        : {};
    const decimals = info.decimals ?? null;
    const supplyRaw = info.supply ?? null;
    const supply = {
      amount: supplyRaw,
      decimals,
      uiAmount:
        supplyRaw !== null && decimals !== null ? num(supplyRaw) / 10 ** decimals : null,
      mintAuthority: info.mintAuthority ?? null,
      freezeAuthority: info.freezeAuthority ?? null,
      isInitialized: info.isInitialized ?? null
    };

    let largestAccounts = [];
    let largestError = null;
    try {
      const largestResult = await rpcCall(fetchImpl, rpcUrl, "getTokenLargestAccounts", [mint], 1);
      const largestRaw = largestResult && Array.isArray(largestResult.value) ? largestResult.value : [];
      largestAccounts = largestRaw.map((a) => ({
        address: a.address,
        amount: a.amount ?? null,
        decimals: a.decimals ?? decimals,
        uiAmount: num(a.uiAmount),
        shareOfSupply:
          supply.uiAmount && num(a.uiAmount) !== null ? num(a.uiAmount) / supply.uiAmount : null
      }));
    } catch (err) {
      largestError = String(err && err.message ? err.message : err);
    }

    return {
      status: largestError ? "partial" : "ok",
      rpcUrl,
      supply,
      largestAccounts,
      largestError,
      slot: accountResult && accountResult.context ? accountResult.context.slot : null
    };
  } catch (err) {
    return { status: "error", rpcUrl, error: String(err && err.message ? err.message : err) };
  }
}
