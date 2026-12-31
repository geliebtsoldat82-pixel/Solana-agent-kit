import { Buffer } from "buffer";
import {
  createAssociatedTokenAccountInstruction,
  createTransferInstruction,
  getAssociatedTokenAddress,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import { mintFor, symbolForMint, tokenBySymbol, TOKENS } from "./tokens";
import type { Balances, Cluster, ExecAction, QuoteInfo, StepSimulation, TokenSymbol } from "./types";
import { amountToRaw, rawToAmount } from "./validate";
import type { WalletProvider } from "./wallet";

if (typeof globalThis.Buffer === "undefined") {
  globalThis.Buffer = Buffer;
}

export function rpcEndpoint(cluster: Cluster): string {
  return `${window.location.origin}/api/rpc?cluster=${cluster}`;
}

export function connectionFor(cluster: Cluster): Connection {
  return new Connection(rpcEndpoint(cluster), "confirmed");
}

export async function loadChainBalances(cluster: Cluster, owner: string): Promise<Balances> {
  const connection = connectionFor(cluster);
  const publicKey = new PublicKey(owner);
  const lamports = await connection.getBalance(publicKey);
  const tokens: Record<string, number> = {};
  for (const token of TOKENS) {
    if (token.symbol !== "SOL") tokens[token.symbol] = 0;
  }

  const accounts = await connection.getParsedTokenAccountsByOwner(publicKey, {
    programId: TOKEN_PROGRAM_ID,
  });
  for (const account of accounts.value) {
    const info = account.account.data.parsed?.info;
    const mint = typeof info?.mint === "string" ? info.mint : "";
    const amount = Number(info?.tokenAmount?.uiAmount ?? 0);
    const symbol = symbolForMint(mint, cluster);
    if (symbol && symbol !== "SOL") tokens[symbol] = (tokens[symbol] ?? 0) + amount;
    else if (mint) tokens[mint] = (tokens[mint] ?? 0) + amount;
  }

  return { sol: lamports / 1_000_000_000, tokens };
}

export async function fetchQuote(action: Extract<ExecAction, { kind: "swap" }>, cluster: Cluster): Promise<QuoteInfo> {
  if (cluster !== "mainnet") {
    throw new Error("Jupiter quotes are available on mainnet.");
  }
  const inputMint = mintFor(action.from, "mainnet");
  const outputMint = mintFor(action.to, "mainnet");
  if (!inputMint || !outputMint) throw new Error("That token pair is not available.");
  const raw = amountToRaw(action.amount, tokenBySymbol(action.from).decimals);
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: raw.toString(),
    slippageBps: String(action.slippageBps),
  });
  const response = await fetch(`/api/quote?${params.toString()}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? "Quote failed.");
  const outDecimals = tokenBySymbol(action.to).decimals;
  const route = Array.isArray(payload.routePlan)
    ? payload.routePlan
        .map((hop: { swapInfo?: { label?: string } }) => hop.swapInfo?.label)
        .filter(Boolean)
        .join(" → ")
    : "Jupiter";
  return {
    outAmount: rawToAmount(BigInt(payload.outAmount), outDecimals),
    priceImpactPct: Number(payload.priceImpactPct ?? 0) * 100,
    route: route || "Jupiter",
    source: "jupiter",
    raw: payload,
  } as QuoteInfo & { raw: unknown };
}

export async function simulateLiveStep(
  cluster: Cluster,
  owner: string,
  balances: Balances,
  action: ExecAction,
): Promise<StepSimulation> {
  if (action.kind === "swap" && cluster !== "mainnet") {
    return {
      actionId: action.id,
      ok: false,
      title: `Swap ${action.amount} ${action.from} to ${action.to}`,
      detail: "Live swaps use Jupiter mainnet routes. Switch the cluster to mainnet, or stay in practice mode.",
      feeSol: 0,
      warnings: [],
    };
  }

  if (action.kind === "swap") {
    try {
      const quote = await fetchQuote(action, cluster);
      const held = action.from === "SOL" ? balances.sol : (balances.tokens[action.from] ?? 0);
      if (held < Number(action.amount)) {
        return fail(action, `Not enough ${action.from}.`);
      }
      return {
        actionId: action.id,
        ok: true,
        title: `Swap ${action.amount} ${action.from} to ${action.to}`,
        detail: `Jupiter quote: about ${quote.outAmount.toFixed(6)} ${action.to} via ${quote.route}.`,
        feeSol: 0.00001,
        warnings: quote.priceImpactPct > 1 ? [`Price impact is ${quote.priceImpactPct.toFixed(2)}%.`] : [],
        quote,
      };
    } catch (error) {
      return fail(action, error instanceof Error ? error.message : "Quote failed.");
    }
  }

  try {
    const built = await buildTransfer(cluster, owner, action);
    const connection = connectionFor(cluster);
    const simulation = await connection.simulateTransaction(built.transaction);
    if (simulation.value.err) {
      return fail(action, "The network simulation rejected this transfer.");
    }
    const fee = (simulation.value.unitsConsumed ? 0.000005 : 0.000005) + (built.createsAccount ? 0.0021 : 0);
    return {
      actionId: action.id,
      ok: true,
      title: action.kind === "transfer-sol" ? `Send ${action.amount} SOL` : `Send ${action.amount} ${action.token}`,
      detail: built.createsAccount
        ? "Simulation succeeded. This transfer also creates the recipient token account."
        : "Simulation succeeded.",
      feeSol: fee,
      warnings: built.createsAccount ? ["The recipient token account will be created, which costs rent."] : [],
    };
  } catch (error) {
    return fail(action, error instanceof Error ? error.message : "Simulation failed.");
  }
}

export async function executeLiveAction(
  cluster: Cluster,
  owner: string,
  action: ExecAction,
  wallet: WalletProvider,
): Promise<string> {
  if (action.kind === "swap") {
    if (cluster !== "mainnet") throw new Error("Live swaps are available on mainnet.");
    const quote = await fetchQuote(action, cluster);
    const rawQuote = (quote as QuoteInfo & { raw?: unknown }).raw;
    if (!rawQuote) throw new Error("The quote expired. Simulate again.");
    const response = await fetch("/api/swap", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ quoteResponse: rawQuote, userPublicKey: owner }),
    });
    const payload = await response.json();
    if (!response.ok || typeof payload.swapTransaction !== "string") {
      throw new Error(payload.error ?? "Jupiter did not return a swap transaction.");
    }
    const transaction = VersionedTransaction.deserialize(Buffer.from(payload.swapTransaction, "base64"));
    return signAndSend(cluster, transaction, wallet);
  }

  const built = await buildTransfer(cluster, owner, action);
  return signAndSend(cluster, built.transaction, wallet);
}

async function buildTransfer(
  cluster: Cluster,
  owner: string,
  action: Exclude<ExecAction, { kind: "swap" }>,
): Promise<{ transaction: Transaction; createsAccount: boolean }> {
  const connection = connectionFor(cluster);
  const from = new PublicKey(owner);
  const to = new PublicKey(action.to);
  const transaction = new Transaction();
  let createsAccount = false;

  if (action.kind === "transfer-sol") {
    transaction.add(
      SystemProgram.transfer({
        fromPubkey: from,
        toPubkey: to,
        lamports: Number(amountToRaw(action.amount, 9)),
      }),
    );
  } else {
    const mintAddress = action.mint || mintFor(action.token, cluster);
    if (!mintAddress) throw new Error(`${action.token} has no mint on ${cluster}.`);
    const mint = new PublicKey(mintAddress);
    const decimals = await mintDecimals(connection, mint, action.token);
    const source = await getAssociatedTokenAddress(mint, from);
    const destination = await getAssociatedTokenAddress(mint, to);
    const destinationInfo = await connection.getAccountInfo(destination);
    if (!destinationInfo) {
      transaction.add(createAssociatedTokenAccountInstruction(from, destination, to, mint));
      createsAccount = true;
    }
    transaction.add(
      createTransferInstruction(source, destination, from, amountToRaw(action.amount, decimals)),
    );
  }

  const latest = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = from;
  transaction.recentBlockhash = latest.blockhash;
  return { transaction, createsAccount };
}

async function mintDecimals(connection: Connection, mint: PublicKey, symbol: TokenSymbol): Promise<number> {
  try {
    return tokenBySymbol(symbol).decimals;
  } catch {
    const info = await connection.getParsedAccountInfo(mint);
    const decimals = (info.value?.data as { parsed?: { info?: { decimals?: number } } } | undefined)?.parsed?.info
      ?.decimals;
    if (typeof decimals !== "number") throw new Error("Could not read the token mint.");
    return decimals;
  }
}

async function signAndSend(
  cluster: Cluster,
  transaction: Transaction | VersionedTransaction,
  wallet: WalletProvider,
): Promise<string> {
  const connection = connectionFor(cluster);
  if (wallet.signTransaction) {
    const signed = await wallet.signTransaction(transaction);
    const signature = await connection.sendRawTransaction(signed.serialize());
    await confirm(connection, signature);
    return signature;
  }
  if (wallet.signAndSendTransaction) {
    const result = await wallet.signAndSendTransaction(transaction);
    await confirm(connection, result.signature);
    return result.signature;
  }
  throw new Error("This wallet cannot sign transactions.");
}

async function confirm(connection: Connection, signature: string) {
  const started = Date.now();
  while (Date.now() - started < 45_000) {
    const status = await connection.getSignatureStatuses([signature]);
    const value = status.value[0];
    if (value?.err) throw new Error("The transaction failed on chain.");
    if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") return;
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  throw new Error("The transaction was sent, but confirmation timed out.");
}

function fail(action: ExecAction, detail: string): StepSimulation {
  const title =
    action.kind === "transfer-sol"
      ? `Send ${action.amount} SOL`
      : action.kind === "transfer-token"
        ? `Send ${action.amount} ${action.token}`
        : `Swap ${action.amount} ${action.from} to ${action.to}`;
  return { actionId: action.id, ok: false, title, detail, feeSol: 0, warnings: [] };
}
