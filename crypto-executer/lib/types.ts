export type Cluster = "mainnet" | "devnet";
export type Mode = "practice" | "live";
export type TokenSymbol = "SOL" | "USDC" | "USDT" | "JUP" | "BONK";

export type TransferSolAction = {
  id: string;
  kind: "transfer-sol";
  to: string;
  amount: string;
};

export type TransferTokenAction = {
  id: string;
  kind: "transfer-token";
  token: TokenSymbol;
  mint: string;
  to: string;
  amount: string;
};

export type SwapAction = {
  id: string;
  kind: "swap";
  from: TokenSymbol;
  to: TokenSymbol;
  amount: string;
  slippageBps: number;
};

export type ExecAction = TransferSolAction | TransferTokenAction | SwapAction;

export type Balances = {
  sol: number;
  tokens: Record<string, number>;
};

export type QuoteInfo = {
  outAmount: number;
  priceImpactPct: number;
  route: string;
  source: "jupiter" | "sample";
};

export type StepSimulation = {
  actionId: string;
  ok: boolean;
  title: string;
  detail: string;
  feeSol: number;
  warnings: string[];
  quote?: QuoteInfo;
};

export type Receipt = {
  id: string;
  at: string;
  mode: Mode;
  cluster: Cluster;
  title: string;
  detail: string;
  status: "confirmed" | "failed";
  signature?: string;
};

export type PriceMap = {
  source: "jupiter" | "sample";
  usd: Record<TokenSymbol, number>;
};
