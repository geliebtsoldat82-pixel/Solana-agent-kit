"use client";

import { useEffect, useMemo, useState } from "react";
import { explorerTx, formatAmount, formatUsd, shortAddress } from "@/lib/format";
import { executeLiveAction, fetchQuote, loadChainBalances, simulateLiveStep } from "@/lib/live";
import {
  applyPracticeQueue,
  cloneBalances,
  portfolioUsd,
  sampleQuote,
  STARTING_LEDGER,
} from "@/lib/practice";
import {
  loadHistory,
  loadLedger,
  loadSettings,
  saveHistory,
  saveLedger,
  saveSettings,
} from "@/lib/storage";
import { mintFor, SAMPLE_PRICES, tokenBySymbol, TOKENS } from "@/lib/tokens";
import type {
  Balances,
  Cluster,
  ExecAction,
  Mode,
  PriceMap,
  QuoteInfo,
  Receipt,
  StepSimulation,
  TokenSymbol,
} from "@/lib/types";
import { isBase58Address, parsePositiveAmount } from "@/lib/validate";
import { getWalletProvider } from "@/lib/wallet";

const TOKEN_CHOICES = TOKENS.map((token) => token.symbol);

export function ExecutorApp() {
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("practice");
  const [cluster, setCluster] = useState<Cluster>("devnet");
  const [ledger, setLedger] = useState<Balances>(cloneBalances(STARTING_LEDGER));
  const [chainBalances, setChainBalances] = useState<Balances | null>(null);
  const [prices, setPrices] = useState<PriceMap>({ source: "sample", usd: SAMPLE_PRICES });
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [watchAddress, setWatchAddress] = useState("");
  const [queue, setQueue] = useState<ExecAction[]>([]);
  const [steps, setSteps] = useState<StepSimulation[] | null>(null);
  const [history, setHistory] = useState<Receipt[]>([]);
  const [status, setStatus] = useState("Practice mode is ready.");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [mainnetAck, setMainnetAck] = useState(false);

  const [kind, setKind] = useState<ExecAction["kind"]>("transfer-sol");
  const [amount, setAmount] = useState("1");
  const [recipient, setRecipient] = useState("11111111111111111111111111111111");
  const [token, setToken] = useState<TokenSymbol>("USDC");
  const [customMint, setCustomMint] = useState("");
  const [swapFrom, setSwapFrom] = useState<TokenSymbol>("SOL");
  const [swapTo, setSwapTo] = useState<TokenSymbol>("USDC");
  const [slippage, setSlippage] = useState("50");

  useEffect(() => {
    const settings = loadSettings();
    setMode(settings.mode);
    setCluster(settings.cluster);
    setLedger(loadLedger());
    setHistory(loadHistory());
    setReady(true);
    void refreshPrices();
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveSettings({ mode, cluster });
  }, [mode, cluster, ready]);

  useEffect(() => {
    if (!ready) return;
    setSteps(null);
    setStatus(
      mode === "practice"
        ? "Practice mode is ready."
        : "Live mode is ready. Connect a wallet to simulate.",
    );
  }, [mode, ready]);

  useEffect(() => {
    if (!ready || mode !== "live") return;
    const address = watchAddress || walletAddress;
    if (!address || !isBase58Address(address)) {
      setChainBalances(null);
      return;
    }
    void refreshChain(address);
  }, [mode, cluster, watchAddress, walletAddress, ready]);

  const balances = mode === "practice" ? ledger : chainBalances;
  const totalUsd = balances ? portfolioUsd(balances, prices) : null;
  const simulationOk = Boolean(steps?.length && steps.every((step) => step.ok) && steps.length === queue.length);

  const holdings = useMemo(() => {
    if (!balances) return [];
    const rows = [{ symbol: "SOL", amount: balances.sol }];
    for (const symbol of TOKEN_CHOICES) {
      if (symbol === "SOL") continue;
      rows.push({ symbol, amount: balances.tokens[symbol] ?? 0 });
    }
    return rows;
  }, [balances]);

  async function refreshPrices() {
    try {
      const response = await fetch("/api/prices");
      const payload = (await response.json()) as PriceMap;
      if (payload?.usd) setPrices(payload);
    } catch {
      setPrices({ source: "sample", usd: SAMPLE_PRICES });
    }
  }

  async function refreshChain(address: string) {
    setStatus(`Reading ${cluster} balances…`);
    try {
      const next = await loadChainBalances(cluster, address);
      setChainBalances(next);
      setStatus(`Loaded ${cluster} balances for ${shortAddress(address)}.`);
    } catch (error) {
      setChainBalances(null);
      setStatus(error instanceof Error ? error.message : "Could not read balances.");
    }
  }

  async function connectWallet() {
    const provider = getWalletProvider();
    if (!provider) {
      setStatus("No Solana wallet was found in this browser. Practice mode still works.");
      return;
    }
    try {
      const result = await provider.connect();
      const address = result.publicKey.toString();
      setWalletAddress(address);
      setWatchAddress(address);
      setStatus(`Wallet connected: ${shortAddress(address)}.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Wallet connection was cancelled.");
    }
  }

  function addAction() {
    const built = buildAction();
    if (typeof built === "string") {
      setStatus(built);
      return;
    }
    setQueue((current) => [...current, built]);
    setSteps(null);
    setStatus("Action added to the queue. Simulate before executing.");
  }

  function buildAction(): ExecAction | string {
    const id = crypto.randomUUID();
    if (kind === "transfer-sol") {
      const parsed = parsePositiveAmount(amount, 9);
      if (!parsed) return "Enter a SOL amount with up to 9 decimal places.";
      if (!isBase58Address(recipient.trim())) return "Enter a valid recipient address.";
      return { id, kind, to: recipient.trim(), amount: parsed };
    }
    if (kind === "transfer-token") {
      const parsed = parsePositiveAmount(amount, tokenBySymbol(token).decimals);
      if (!parsed) return `Enter a ${token} amount within that token's decimals.`;
      if (!isBase58Address(recipient.trim())) return "Enter a valid recipient address.";
      const mint = customMint.trim() || mintFor(token, cluster) || "";
      if (mode === "live" && !isBase58Address(mint)) return `Set a mint address for ${token} on ${cluster}.`;
      return { id, kind, token, mint, to: recipient.trim(), amount: parsed };
    }
    const parsed = parsePositiveAmount(amount, tokenBySymbol(swapFrom).decimals);
    if (!parsed) return `Enter a ${swapFrom} amount within that token's decimals.`;
    if (swapFrom === swapTo) return "Choose two different tokens to swap.";
    const bps = Number(slippage);
    if (!Number.isInteger(bps) || bps < 1 || bps > 1000) return "Slippage must be a whole number from 1 to 1000 bps.";
    return { id, kind: "swap", from: swapFrom, to: swapTo, amount: parsed, slippageBps: bps };
  }

  async function simulateQueue() {
    if (queue.length === 0) {
      setStatus("Add an action before simulating.");
      return;
    }
    setBusy(true);
    setStatus("Simulating the queue…");
    try {
      if (mode === "practice") {
        const quotes = await practiceQuotes(queue, prices);
        const result = applyPracticeQueue(ledger, queue, quotes);
        setSteps(result.steps);
        setStatus(result.ok ? "Simulation passed. The queue is ready to execute." : "Simulation stopped on a failed step.");
      } else {
        const owner = walletAddress;
        if (!owner) {
          setStatus("Connect a wallet before simulating a live queue.");
          return;
        }
        if ((watchAddress || owner) !== owner) {
          setStatus("Live execution uses the connected wallet. Point the watch address back to that wallet.");
          return;
        }
        const current = chainBalances ?? (await loadChainBalances(cluster, owner));
        const liveSteps: StepSimulation[] = [];
        for (const action of queue) {
          const step = await simulateLiveStep(cluster, owner, current, action);
          liveSteps.push(step);
          if (!step.ok) break;
        }
        setSteps(liveSteps);
        setStatus(
          liveSteps.every((step) => step.ok) && liveSteps.length === queue.length
            ? "Live simulation passed. Confirm to sign."
            : "Live simulation stopped on a failed step.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function requestExecute() {
    if (!simulationOk) {
      setStatus("Simulate the current queue successfully before executing.");
      return;
    }
    setMainnetAck(false);
    setConfirmOpen(true);
  }

  async function executeQueue() {
    if (mode === "live" && cluster === "mainnet" && !mainnetAck) {
      setStatus("Confirm that you want to send mainnet transactions.");
      return;
    }
    setConfirmOpen(false);
    setBusy(true);
    try {
      if (mode === "practice") {
        const quotes = Object.fromEntries((steps ?? []).map((step) => [step.actionId, step.quote]));
        const result = applyPracticeQueue(ledger, queue, quotes);
        if (result.ok) {
          const receipts = result.steps.map((step, index) =>
            receiptFromStep(step, queue[index], mode, cluster, true),
          );
          setLedger(result.balances);
          saveLedger(result.balances);
          setQueue([]);
          setSteps(null);
          pushHistory(receipts);
          setStatus("Practice queue executed. Balances updated on this browser.");
        } else {
          const failed = result.steps.find((step) => !step.ok) ?? result.steps[result.steps.length - 1];
          if (failed) {
            pushHistory([receiptFromStep(failed, undefined, mode, cluster, false)]);
          }
          setStatus("Practice execution stopped. Balances were left unchanged.");
        }
        return;
      }

      const provider = getWalletProvider();
      if (!provider || !walletAddress) {
        setStatus("Connect a wallet before executing live actions.");
        return;
      }
      const receipts: Receipt[] = [];
      for (const action of queue) {
        try {
          setStatus(`Waiting for the wallet to sign ${labelAction(action)}…`);
          const signature = await executeLiveAction(cluster, walletAddress, action, provider);
          receipts.push({
            id: crypto.randomUUID(),
            at: new Date().toISOString(),
            mode,
            cluster,
            title: labelAction(action),
            detail: "Confirmed on chain.",
            status: "confirmed",
            signature,
          });
        } catch (error) {
          receipts.push({
            id: crypto.randomUUID(),
            at: new Date().toISOString(),
            mode,
            cluster,
            title: labelAction(action),
            detail: error instanceof Error ? error.message : "Execution failed.",
            status: "failed",
          });
          pushHistory(receipts);
          setStatus("Live execution stopped after a failed step.");
          await refreshChain(walletAddress);
          return;
        }
      }
      pushHistory(receipts);
      setQueue([]);
      setSteps(null);
      await refreshChain(walletAddress);
      setStatus("Live queue confirmed.");
    } finally {
      setBusy(false);
    }
  }

  function pushHistory(receipts: Receipt[]) {
    setHistory((current) => {
      const next = [...receipts, ...current].slice(0, 40);
      saveHistory(next);
      return next;
    });
  }

  function resetPractice() {
    const fresh = cloneBalances(STARTING_LEDGER);
    setLedger(fresh);
    saveLedger(fresh);
    setSteps(null);
    setStatus("Practice balances reset.");
  }

  if (!ready) {
    return <main className="shell"><p className="status">Loading crypto-Executer…</p></main>;
  }

  return (
    <main className="shell">
      <header className="top">
        <div>
          <p className="eyebrow">Solana action desk</p>
          <h1>crypto-Executer</h1>
        </div>
        <div className="controls">
          <div className="segment" role="group" aria-label="Cluster">
            <button type="button" className={cluster === "devnet" ? "on" : ""} onClick={() => setCluster("devnet")}>
              Devnet
            </button>
            <button type="button" className={cluster === "mainnet" ? "on" : ""} onClick={() => setCluster("mainnet")}>
              Mainnet
            </button>
          </div>
          <div className="segment" role="group" aria-label="Mode">
            <button type="button" className={mode === "practice" ? "on" : ""} onClick={() => setMode("practice")}>
              Practice
            </button>
            <button type="button" className={mode === "live" ? "on" : ""} onClick={() => setMode("live")}>
              Live
            </button>
          </div>
          <button type="button" className="wallet" onClick={() => void connectWallet()}>
            {walletAddress ? shortAddress(walletAddress) : "Connect wallet"}
          </button>
        </div>
      </header>

      <p className={`banner ${mode}`}>
        {mode === "practice"
          ? "Practice mode updates a local balance sheet in this browser. Nothing is sent to Solana."
          : "Live mode reads the chain and asks your wallet to sign. The app never asks for a private key."}
      </p>
      <p className="status" role="status">{status}</p>

      <section className="grid">
        <article className="panel">
          <div className="panel-head">
            <h2>Portfolio</h2>
            <span>{prices.source === "jupiter" ? "Jupiter prices" : "Sample prices"}</span>
          </div>
          {mode === "live" && (
            <label className="field">
              Watch address
              <input
                value={watchAddress}
                onChange={(event) => setWatchAddress(event.target.value.trim())}
                placeholder="Solana address"
                spellCheck={false}
              />
            </label>
          )}
          <p className="total">{totalUsd === null ? "—" : formatUsd(totalUsd)}</p>
          <ul className="holdings">
            {holdings.map((row) => (
              <li key={row.symbol}>
                <span>{row.symbol}</span>
                <strong>{formatAmount(row.amount, row.symbol)}</strong>
              </li>
            ))}
          </ul>
          {mode === "practice" ? (
            <button type="button" className="ghost" onClick={resetPractice}>Reset practice balances</button>
          ) : (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const address = watchAddress || walletAddress;
                if (address) void refreshChain(address);
              }}
            >
              Refresh balances
            </button>
          )}
        </article>

        <article className="panel">
          <div className="panel-head">
            <h2>New action</h2>
            <span>Compose the next step</span>
          </div>
          <label className="field">
            Action
            <select value={kind} onChange={(event) => setKind(event.target.value as ExecAction["kind"])}>
              <option value="transfer-sol">Transfer SOL</option>
              <option value="transfer-token">Transfer token</option>
              <option value="swap">Swap</option>
            </select>
          </label>
          {kind === "transfer-token" && (
            <label className="field">
              Token
              <select value={token} onChange={(event) => setToken(event.target.value as TokenSymbol)}>
                {TOKEN_CHOICES.filter((symbol) => symbol !== "SOL").map((symbol) => (
                  <option key={symbol}>{symbol}</option>
                ))}
              </select>
            </label>
          )}
          {kind === "transfer-token" && mode === "live" && (
            <label className="field">
              Mint
              <input
                value={customMint}
                onChange={(event) => setCustomMint(event.target.value.trim())}
                placeholder={mintFor(token, cluster) ?? "Mint address"}
                spellCheck={false}
              />
            </label>
          )}
          {kind === "swap" && (
            <div className="pair">
              <label className="field">
                From
                <select value={swapFrom} onChange={(event) => setSwapFrom(event.target.value as TokenSymbol)}>
                  {TOKEN_CHOICES.map((symbol) => (
                    <option key={symbol}>{symbol}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                To
                <select value={swapTo} onChange={(event) => setSwapTo(event.target.value as TokenSymbol)}>
                  {TOKEN_CHOICES.map((symbol) => (
                    <option key={symbol}>{symbol}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <label className="field">
            Amount
            <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" />
          </label>
          {kind !== "swap" && (
            <label className="field">
              Recipient
              <input value={recipient} onChange={(event) => setRecipient(event.target.value.trim())} spellCheck={false} />
            </label>
          )}
          {kind === "swap" && (
            <label className="field">
              Slippage, bps
              <input value={slippage} onChange={(event) => setSlippage(event.target.value)} inputMode="numeric" />
            </label>
          )}
          <button type="button" className="primary" onClick={addAction}>Add to queue</button>
        </article>

        <article className="panel wide">
          <div className="panel-head">
            <h2>Queue</h2>
            <span>{queue.length} waiting</span>
          </div>
          {queue.length === 0 ? (
            <p className="empty">The queue is empty. Add a transfer or a swap.</p>
          ) : (
            <ol className="queue">
              {queue.map((action, index) => (
                <li key={action.id}>
                  <div>
                    <strong>{index + 1}. {labelAction(action)}</strong>
                    <span>{detailAction(action)}</span>
                    {steps?.find((step) => step.actionId === action.id) && (
                      <em className={steps.find((step) => step.actionId === action.id)?.ok ? "ok" : "bad"}>
                        {steps.find((step) => step.actionId === action.id)?.detail}
                      </em>
                    )}
                  </div>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => {
                      setQueue((current) => current.filter((item) => item.id !== action.id));
                      setSteps(null);
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="row">
            <button type="button" className="ghost" disabled={busy} onClick={() => void simulateQueue()}>
              Simulate queue
            </button>
            <button type="button" className="primary" disabled={busy || !simulationOk} onClick={requestExecute}>
              Execute queue
            </button>
          </div>
        </article>

        <article className="panel wide">
          <div className="panel-head">
            <h2>Activity</h2>
            <span>Saved in this browser</span>
          </div>
          {history.length === 0 ? (
            <p className="empty">Receipts appear here after a queue runs.</p>
          ) : (
            <ul className="history">
              {history.map((receipt) => (
                <li key={receipt.id}>
                  <div>
                    <strong>{receipt.title}</strong>
                    <span>
                      {receipt.mode} · {receipt.cluster} · {receipt.status}
                    </span>
                    <em>{receipt.detail}</em>
                  </div>
                  {receipt.signature && (
                    <a href={explorerTx(receipt.signature, receipt.cluster)} target="_blank" rel="noreferrer">
                      Explorer
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>

      {confirmOpen && (
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="dialog">
            <h2 id="confirm-title">Confirm execution</h2>
            <p>
              {mode === "practice"
                ? "This updates the practice balance sheet only."
                : `Your wallet will be asked to sign ${queue.length} ${cluster} transaction${queue.length === 1 ? "" : "s"}.`}
            </p>
            <ul>
              {(steps ?? []).map((step) => (
                <li key={step.actionId}>{step.title}: {step.detail}</li>
              ))}
            </ul>
            {mode === "live" && cluster === "mainnet" && (
              <label className="check">
                <input type="checkbox" checked={mainnetAck} onChange={(event) => setMainnetAck(event.target.checked)} />
                I want to send these transactions on mainnet.
              </label>
            )}
            <div className="row">
              <button type="button" className="ghost" onClick={() => setConfirmOpen(false)}>Cancel</button>
              <button
                type="button"
                className="primary"
                disabled={mode === "live" && cluster === "mainnet" && !mainnetAck}
                onClick={() => void executeQueue()}
              >
                Confirm execution
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

async function practiceQuotes(queue: ExecAction[], prices: PriceMap): Promise<Record<string, QuoteInfo>> {
  const quotes: Record<string, QuoteInfo> = {};
  for (const action of queue) {
    if (action.kind !== "swap") continue;
    try {
      quotes[action.id] = await fetchQuote(action, "mainnet");
    } catch {
      quotes[action.id] = sampleQuote(action.from, action.to, Number(action.amount), prices.usd);
    }
  }
  return quotes;
}

function labelAction(action: ExecAction): string {
  if (action.kind === "transfer-sol") return `Send ${action.amount} SOL`;
  if (action.kind === "transfer-token") return `Send ${action.amount} ${action.token}`;
  return `Swap ${action.amount} ${action.from} to ${action.to}`;
}

function detailAction(action: ExecAction): string {
  if (action.kind === "swap") return `Slippage ${action.slippageBps} bps`;
  return `To ${shortAddress(action.to)}`;
}

function receiptFromStep(
  step: StepSimulation,
  action: ExecAction | undefined,
  mode: Mode,
  cluster: Cluster,
  ok: boolean,
): Receipt {
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    mode,
    cluster,
    title: step.title || (action ? labelAction(action) : "Action"),
    detail: ok ? `Practice receipt. ${step.detail}` : step.detail,
    status: step.ok && ok ? "confirmed" : "failed",
  };
}
