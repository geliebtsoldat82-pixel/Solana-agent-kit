# crypto-Executer

A web console for lining up Solana actions, simulating them, and executing them only after you confirm.

## What it does

- **Practice mode** (the default) keeps a local balance sheet in your browser. Transfers and swaps change those balances and write receipts. Nothing is sent to the chain.
- **Live mode** reads balances from Solana, asks your browser wallet to sign, and broadcasts the signed transaction. Mainnet execution asks for an extra confirmation.
- The queue can hold SOL transfers, SPL token transfers, and Jupiter swaps. Simulation runs before execution, and the queue stops if a step fails.

## Run it

```bash
cd crypto-executer
npm install
npm run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123).

```bash
npm test
npm run build
```

## Safety

- Practice mode is on when the app opens.
- The app never asks for a private key. Live signing stays in the wallet extension.
- RPC, price, and quote requests go through this app's server routes, which only call fixed Solana, Jupiter, and price hosts.
- Devnet is the default cluster. Mainnet live execution requires the confirmation checkbox.

Jupiter swaps are available on mainnet. On devnet, live swaps stay disabled because Jupiter routes mainnet liquidity. Practice swaps can still use a mainnet quote as a price reference, and the receipt says so.
