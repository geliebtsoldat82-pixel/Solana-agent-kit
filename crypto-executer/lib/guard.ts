import { isBase58Address } from "./validate";

const hits = new Map<string, number[]>();

export const RPC_METHODS = new Set([
  "getHealth",
  "getBalance",
  "getAccountInfo",
  "getTokenAccountsByOwner",
  "getLatestBlockhash",
  "getFeeForMessage",
  "getSignatureStatuses",
  "getTransaction",
  "simulateTransaction",
  "sendTransaction",
  "getRecentPrioritizationFees",
  "getMinimumBalanceForRentExemption",
  "isBlockhashValid",
]);

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim();
  return ip || "local";
}

export function allow(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export function clusterFrom(value: string | null): "mainnet" | "devnet" | null {
  if (value === "mainnet" || value === "devnet") return value;
  return null;
}

export function rpcUpstream(cluster: "mainnet" | "devnet"): string {
  return cluster === "mainnet"
    ? "https://api.mainnet-beta.solana.com"
    : "https://api.devnet.solana.com";
}

export function validMint(value: string | null): value is string {
  return typeof value === "string" && isBase58Address(value);
}

export function validAmountRaw(value: string | null): value is string {
  return typeof value === "string" && /^[1-9]\d{0,18}$/.test(value);
}

export function validSlippage(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const bps = Number(value);
  if (bps < 1 || bps > 1000) return null;
  return bps;
}

export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > maxBytes) throw new Error("Request is too large.");
  const text = await request.text();
  if (text.length > maxBytes) throw new Error("Request is too large.");
  return JSON.parse(text) as unknown;
}
