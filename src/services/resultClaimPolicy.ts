import type { ResultClaimStatus, ResultReviewDecision } from "../types/domain.js";
import { AppError } from "../utils/AppError.js";

export const RESULT_RESPONSE_WINDOW_HOURS = 24;
export const RESULT_RESPONSE_REMINDER_LEAD_HOURS = 2;

export function isResultResponseWindowExpired(
  claim: { opponent_response_due_at?: string | null; opponent_response_overdue_at?: string | null },
  now = Date.now()
) {
  if (claim.opponent_response_overdue_at) return true;
  const responseDueAt = claim.opponent_response_due_at ? new Date(claim.opponent_response_due_at).getTime() : Number.NaN;
  return Number.isFinite(responseDueAt) && responseDueAt <= now;
}

export function assertClaimCanBeReviewed(
  claim: { status: ResultClaimStatus; opponent_response_due_at?: string | null; opponent_response_overdue_at?: string | null },
  decision: ResultReviewDecision,
  now = Date.now()
) {
  const responseWindowExpired = isResultResponseWindowExpired(claim, now);

  if (decision === "approve_claim" && claim.status !== "opponent_agreed") {
    throw new AppError(
      "The opponent must agree to the result before the winner can be approved. Mark it disputed or wait for the opponent response.",
      409,
      "RESULT_CLAIM_OPPONENT_AGREEMENT_REQUIRED"
    );
  }

  if ((decision === "approve_no_response" || decision === "opponent_timeout_awarded") && (claim.status !== "submitted" || !responseWindowExpired)) {
    throw new AppError(
      "No-response approval is available only after the opponent response window has expired.",
      409,
      "RESULT_CLAIM_RESPONSE_WINDOW_ACTIVE"
    );
  }

  if (decision === "reject_claim" && claim.status === "opponent_agreed") {
    throw new AppError(
      "The opponent has agreed to this result. Approve the claim, mark it disputed with a review reason, or void the match if the evidence is invalid.",
      409,
      "RESULT_CLAIM_REJECTION_NEEDS_DISPUTE"
    );
  }
}
