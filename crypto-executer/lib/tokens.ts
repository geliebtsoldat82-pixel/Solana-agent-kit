import type { Cluster, TokenSymbol } from "./types";

export const SOL_MINT = "So11111111111111111111111111111111111111112";

export type TokenInfo = {
  symbol: TokenSymbol;
  name: string;
  decimals: number;
  mainnetMint: string;
  devnetMint: string | null;
};

export const TOKENS: TokenInfo[] = [
  {
    symbol: "SOL",
    name: "Solana",
    decimals: 9,
    mainnetMint: SOL_MINT,
    devnetMint: SOL_MINT,
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    mainnetMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    devnetMint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
  },
  {
    symbol: "USDT",
    name: "Tether",
    decimals: 6,
    mainnetMint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    devnetMint: null,
  },
  {
    symbol: "JUP",
    name: "Jupiter",
    decimals: 6,
    mainnetMint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    devnetMint: null,
  },
  {
    symbol: "BONK",
    name: "Bonk",
    decimals: 5,
    mainnetMint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    devnetMint: null,
  },
];

export const SAMPLE_PRICES: Record<TokenSymbol, number> = {
  SOL: 60,
  USDC: 1,
  USDT: 1,
  JUP: 0.4,
  BONK: 0.00002,
};

export function tokenBySymbol(symbol: TokenSymbol): TokenInfo {
  const token = TOKENS.find((item) => item.symbol === symbol);
  if (!token) throw new Error(`Unknown token ${symbol}`);
  return token;
}

export function mintFor(symbol: TokenSymbol, cluster: Cluster): string | null {
  const token = tokenBySymbol(symbol);
  return cluster === "mainnet" ? token.mainnetMint : token.devnetMint;
}

export function symbolForMint(mint: string, cluster: Cluster): TokenSymbol | null {
  const match = TOKENS.find((token) => mintFor(token.symbol, cluster) === mint);
  return match?.symbol ?? null;
}

export const PRACTICE_FEE_SOL = 0.00001;
export const RENT_BUFFER_SOL = 0.0021;
