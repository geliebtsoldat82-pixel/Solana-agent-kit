import type { Transaction, VersionedTransaction } from "@solana/web3.js";

export type WalletProvider = {
  isPhantom?: boolean;
  publicKey?: { toString(): string } | null;
  connect: (options?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString(): string } }>;
  disconnect?: () => Promise<void>;
  signTransaction?: <T extends Transaction | VersionedTransaction>(transaction: T) => Promise<T>;
  signAndSendTransaction?: (
    transaction: Transaction | VersionedTransaction,
  ) => Promise<{ signature: string }>;
};

export function getWalletProvider(): WalletProvider | null {
  if (typeof window === "undefined") return null;
  const injected = (window as Window & { solana?: WalletProvider }).solana;
  return injected ?? null;
}
