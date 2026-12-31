import assert from "node:assert/strict";
import test from "node:test";
import { applyPracticeQueue, STARTING_LEDGER } from "./practice";
import type { ExecAction } from "./types";

const recipient = "11111111111111111111111111111111";

test("a SOL transfer reduces the practice balance and records the fee", () => {
  const action: ExecAction = {
    id: "1",
    kind: "transfer-sol",
    to: recipient,
    amount: "1.5",
  };
  const result = applyPracticeQueue(STARTING_LEDGER, [action], {});
  assert.equal(result.ok, true);
  assert.equal(result.balances.sol, 25 - 1.5 - 0.00001);
});

test("a queue stops when a later step cannot be paid", () => {
  const actions: ExecAction[] = [
    { id: "1", kind: "transfer-sol", to: recipient, amount: "20" },
    { id: "2", kind: "transfer-sol", to: recipient, amount: "10" },
  ];
  const result = applyPracticeQueue(STARTING_LEDGER, actions, {});
  assert.equal(result.ok, false);
  assert.equal(result.steps.length, 2);
  assert.equal(result.steps[1]?.ok, false);
  assert.equal(result.balances.sol, 25 - 20 - 0.00001);
});

test("a practice swap credits the quoted output", () => {
  const action: ExecAction = {
    id: "swap",
    kind: "swap",
    from: "SOL",
    to: "USDC",
    amount: "2",
    slippageBps: 50,
  };
  const result = applyPracticeQueue(STARTING_LEDGER, [action], {
    swap: {
      outAmount: 118.5,
      priceImpactPct: 0.01,
      route: "Meteora",
      source: "jupiter",
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.balances.sol, 25 - 2 - 0.00001);
  assert.equal(result.balances.tokens.USDC, 1500 + 118.5);
});
