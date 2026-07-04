import { describe, expect, it } from "vitest";
import { applyWalletDeltas } from "./walletAccounting.js";

describe("walletAccounting", () => {
  it("moves money from available to locked without changing total user balance", () => {
    const next = applyWalletDeltas(
      { availableBalanceMinor: 500000, lockedBalanceMinor: 0, winningsBalanceMinor: 0 },
      [
        { bucket: "available", direction: "debit", amountMinor: 200000 },
        { bucket: "locked", direction: "credit", amountMinor: 200000 }
      ]
    );

    expect(next).toEqual({
      availableBalanceMinor: 300000,
      lockedBalanceMinor: 200000,
      winningsBalanceMinor: 0
    });
  });

  it("rejects transactions that would make any bucket negative", () => {
    expect(() =>
      applyWalletDeltas(
        { availableBalanceMinor: 100000, lockedBalanceMinor: 0, winningsBalanceMinor: 0 },
        [{ bucket: "available", direction: "debit", amountMinor: 150000 }]
      )
    ).toThrow("Wallet transaction would make a balance negative.");
  });

  it("rejects zero or fractional ledger amounts", () => {
    expect(() =>
      applyWalletDeltas(
        { availableBalanceMinor: 100000, lockedBalanceMinor: 0, winningsBalanceMinor: 0 },
        [{ bucket: "available", direction: "credit", amountMinor: 0 }]
      )
    ).toThrow("Wallet ledger amount must be a positive integer.");
  });
});
