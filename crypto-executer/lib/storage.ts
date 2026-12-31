import { STARTING_LEDGER, cloneBalances } from "./practice";
import type { Balances, Cluster, Mode, Receipt } from "./types";

const LEDGER_KEY = "crypto-executer:ledger";
const HISTORY_KEY = "crypto-executer:history";
const SETTINGS_KEY = "crypto-executer:settings";

export type Settings = {
  mode: Mode;
  cluster: Cluster;
};

export function loadLedger(): Balances {
  const parsed = readJson<Balances>(LEDGER_KEY);
  if (!parsed || typeof parsed.sol !== "number" || !parsed.tokens) return cloneBalances(STARTING_LEDGER);
  return parsed;
}

export function saveLedger(ledger: Balances) {
  localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger));
}

export function loadHistory(): Receipt[] {
  const parsed = readJson<Receipt[]>(HISTORY_KEY);
  return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
}

export function saveHistory(history: Receipt[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 40)));
}

export function loadSettings(): Settings {
  const parsed = readJson<Settings>(SETTINGS_KEY);
  return {
    mode: parsed?.mode === "live" ? "live" : "practice",
    cluster: parsed?.cluster === "mainnet" ? "mainnet" : "devnet",
  };
}

export function saveSettings(settings: Settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
