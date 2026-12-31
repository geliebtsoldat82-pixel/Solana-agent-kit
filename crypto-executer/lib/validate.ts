const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isBase58Address(value: string): boolean {
  return BASE58.test(value);
}

export function parsePositiveAmount(raw: string, maxDecimals: number): string | null {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  if (fraction.length > maxDecimals) return null;
  if (whole.length > 12) return null;
  const numeric = Number(trimmed);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return trimmed;
}

export function amountToRaw(amount: string, decimals: number): bigint {
  const [whole, fraction = ""] = amount.split(".");
  const padded = `${fraction}${"0".repeat(decimals)}`.slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || "0");
}

export function rawToAmount(raw: bigint, decimals: number): number {
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const fraction = raw % base;
  return Number(whole) + Number(fraction) / Number(base);
}
