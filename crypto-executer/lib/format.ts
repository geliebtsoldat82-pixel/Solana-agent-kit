import type { TokenSymbol } from "./types";
import { tokenBySymbol } from "./tokens";

export function formatAmount(value: number, symbol?: TokenSymbol | string): string {
  if (!Number.isFinite(value)) return "—";
  const decimals = symbol && isKnown(symbol) ? tokenBySymbol(symbol).decimals : 6;
  const digits = symbol === "SOL" ? Math.min(decimals, 6) : Math.min(decimals, 4);
  return value.toLocaleString("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

export function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
}

export function shortAddress(value: string): string {
  if (value.length < 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

export function explorerTx(signature: string, cluster: "mainnet" | "devnet"): string {
  const suffix = cluster === "devnet" ? "?cluster=devnet" : "";
  return `https://explorer.solana.com/tx/${signature}${suffix}`;
}

function isKnown(symbol: string): symbol is TokenSymbol {
  return symbol === "SOL" || symbol === "USDC" || symbol === "USDT" || symbol === "JUP" || symbol === "BONK";
}
