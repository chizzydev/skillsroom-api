import type { WalletBalanceBucket, WalletLedgerDirection } from "../types/domain.js";
import { AppError } from "../utils/AppError.js";

export type WalletBalances = {
  availableBalanceMinor: number;
  lockedBalanceMinor: number;
  winningsBalanceMinor: number;
};

export type WalletDelta = {
  bucket: WalletBalanceBucket;
  direction: WalletLedgerDirection;
  amountMinor: number;
};

function bucketKey(bucket: WalletBalanceBucket): keyof WalletBalances {
  if (bucket === "available") return "availableBalanceMinor";
  if (bucket === "locked") return "lockedBalanceMinor";
  return "winningsBalanceMinor";
}

export function applyWalletDeltas(current: WalletBalances, deltas: WalletDelta[]): WalletBalances {
  if (!deltas.length) {
    throw new AppError("Wallet transaction must include at least one ledger entry.", 500, "WALLET_LEDGER_EMPTY");
  }

  const next = { ...current };

  for (const delta of deltas) {
    if (!Number.isInteger(delta.amountMinor) || delta.amountMinor <= 0) {
      throw new AppError("Wallet ledger amount must be a positive integer.", 500, "WALLET_LEDGER_AMOUNT_INVALID");
    }

    const key = bucketKey(delta.bucket);
    const signedAmount = delta.direction === "credit" ? delta.amountMinor : -delta.amountMinor;
    next[key] += signedAmount;

    if (next[key] < 0) {
      throw new AppError("Wallet transaction would make a balance negative.", 409, "WALLET_INSUFFICIENT_BALANCE", {
        bucket: delta.bucket,
        attempted_amount_minor: delta.amountMinor
      });
    }
  }

  return next;
}
