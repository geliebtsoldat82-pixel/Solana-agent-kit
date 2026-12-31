import { PRACTICE_FEE_SOL, SAMPLE_PRICES, tokenBySymbol } from "./tokens";
import type {
  Balances,
  ExecAction,
  PriceMap,
  QuoteInfo,
  StepSimulation,
  TokenSymbol,
} from "./types";

export const STARTING_LEDGER: Balances = {
  sol: 25,
  tokens: {
    USDC: 1500,
    USDT: 250,
    JUP: 80,
    BONK: 12_000_000,
  },
};

export function cloneBalances(balances: Balances): Balances {
  return { sol: balances.sol, tokens: { ...balances.tokens } };
}

export function balanceOf(balances: Balances, symbol: TokenSymbol): number {
  if (symbol === "SOL") return balances.sol;
  return balances.tokens[symbol] ?? 0;
}

export function sampleQuote(
  from: TokenSymbol,
  to: TokenSymbol,
  amount: number,
  prices: Record<TokenSymbol, number> = SAMPLE_PRICES,
): QuoteInfo {
  const out = (amount * prices[from] * 0.997) / prices[to];
  return {
    outAmount: out,
    priceImpactPct: 0.3,
    route: "Sample rate",
    source: "sample",
  };
}

export function simulatePracticeStep(
  balances: Balances,
  action: ExecAction,
  quote?: QuoteInfo,
): { step: StepSimulation; next: Balances } {
  const next = cloneBalances(balances);
  const warnings: string[] = [];

  if (action.kind === "transfer-sol") {
    const amount = Number(action.amount);
    const fee = PRACTICE_FEE_SOL;
    if (next.sol < amount + fee) {
      return fail(action, next, "Not enough SOL for the transfer and the fee.");
    }
    next.sol = round(next.sol - amount - fee);
    return ok(action, next, `Send ${action.amount} SOL`, `Fee ${fee} SOL. Recipient ${action.to}.`, fee, warnings);
  }

  if (action.kind === "transfer-token") {
    const amount = Number(action.amount);
    const held = next.tokens[action.token] ?? 0;
    if (held < amount) {
      return fail(action, next, `Not enough ${action.token}.`);
    }
    if (next.sol < PRACTICE_FEE_SOL) {
      return fail(action, next, "Not enough SOL to pay the fee.");
    }
    next.tokens[action.token] = round(held - amount);
    next.sol = round(next.sol - PRACTICE_FEE_SOL);
    return ok(
      action,
      next,
      `Send ${action.amount} ${action.token}`,
      `Fee ${PRACTICE_FEE_SOL} SOL. Recipient ${action.to}.`,
      PRACTICE_FEE_SOL,
      warnings,
    );
  }

  const amount = Number(action.amount);
  const held = balanceOf(next, action.from);
  const fee = PRACTICE_FEE_SOL;
  if (held < amount || (action.from !== "SOL" && next.sol < fee) || (action.from === "SOL" && next.sol < amount + fee)) {
    return fail(action, next, `Not enough ${action.from} for this swap.`);
  }
  const resolved = quote ?? sampleQuote(action.from, action.to, amount);
  if (resolved.source === "sample") {
    warnings.push("Jupiter was unavailable, so this step used the sample rate.");
  }
  debit(next, action.from, amount);
  credit(next, action.to, resolved.outAmount);
  next.sol = round(next.sol - fee);
  return {
    step: {
      actionId: action.id,
      ok: true,
      title: `Swap ${action.amount} ${action.from} to ${action.to}`,
      detail: `Receive about ${resolved.outAmount.toFixed(6)} ${action.to} via ${resolved.route}.`,
      feeSol: fee,
      warnings,
      quote: resolved,
    },
    next,
  };
}

export function applyPracticeQueue(
  start: Balances,
  actions: ExecAction[],
  quotes: Record<string, QuoteInfo | undefined>,
): { steps: StepSimulation[]; balances: Balances; ok: boolean } {
  let current = cloneBalances(start);
  const steps: StepSimulation[] = [];
  for (const action of actions) {
    const result = simulatePracticeStep(current, action, quotes[action.id]);
    steps.push(result.step);
    if (!result.step.ok) return { steps, balances: current, ok: false };
    current = result.next;
  }
  return { steps, balances: current, ok: true };
}

export function portfolioUsd(balances: Balances, prices: PriceMap): number {
  let total = balances.sol * prices.usd.SOL;
  for (const [symbol, amount] of Object.entries(balances.tokens)) {
    const price = prices.usd[symbol as TokenSymbol];
    if (price) total += amount * price;
  }
  return total;
}

function debit(balances: Balances, symbol: TokenSymbol, amount: number) {
  if (symbol === "SOL") balances.sol = round(balances.sol - amount);
  else balances.tokens[symbol] = round((balances.tokens[symbol] ?? 0) - amount);
}

function credit(balances: Balances, symbol: TokenSymbol, amount: number) {
  if (symbol === "SOL") balances.sol = round(balances.sol + amount);
  else balances.tokens[symbol] = round((balances.tokens[symbol] ?? 0) + amount);
}

function ok(
  action: ExecAction,
  next: Balances,
  title: string,
  detail: string,
  feeSol: number,
  warnings: string[],
) {
  return {
    step: { actionId: action.id, ok: true, title, detail, feeSol, warnings },
    next,
  };
}

function fail(action: ExecAction, next: Balances, detail: string) {
  return {
    step: {
      actionId: action.id,
      ok: false,
      title: describe(action),
      detail,
      feeSol: 0,
      warnings: [],
    },
    next,
  };
}

function describe(action: ExecAction): string {
  if (action.kind === "transfer-sol") return `Send ${action.amount} SOL`;
  if (action.kind === "transfer-token") return `Send ${action.amount} ${action.token}`;
  return `Swap ${action.amount} ${action.from} to ${action.to}`;
}

function round(value: number): number {
  return Math.round(value * 1e9) / 1e9;
}

export function decimalsFor(symbol: TokenSymbol): number {
  return tokenBySymbol(symbol).decimals;
}
