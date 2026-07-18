import { describe, expect, it } from "vitest";
import { assertClaimCanBeReviewed, isResultResponseWindowExpired } from "./resultClaimPolicy.js";
import { AppError } from "../utils/AppError.js";

const now = new Date("2026-07-18T08:00:00.000Z").getTime();
const futureDue = new Date(now + 60 * 60 * 1000).toISOString();
const pastDue = new Date(now - 60 * 1000).toISOString();

describe("resultClaimPolicy", () => {
  it("keeps winner approval locked until the opponent agrees", () => {
    expect(() =>
      assertClaimCanBeReviewed({ status: "submitted", opponent_response_due_at: futureDue }, "approve_claim", now)
    ).toThrow(AppError);
  });

  it("allows normal winner approval after the opponent agrees", () => {
    expect(() =>
      assertClaimCanBeReviewed({ status: "opponent_agreed", opponent_response_due_at: futureDue }, "approve_claim", now)
    ).not.toThrow();
  });

  it("keeps no-response approval locked while the 24-hour response window is active", () => {
    expect(() =>
      assertClaimCanBeReviewed({ status: "submitted", opponent_response_due_at: futureDue }, "approve_no_response", now)
    ).toThrow(AppError);
  });

  it("allows no-response approval after the response deadline passes", () => {
    expect(() =>
      assertClaimCanBeReviewed({ status: "submitted", opponent_response_due_at: pastDue }, "approve_no_response", now)
    ).not.toThrow();
  });

  it("allows timeout award after the response deadline passes", () => {
    expect(() =>
      assertClaimCanBeReviewed({ status: "submitted", opponent_response_due_at: pastDue }, "opponent_timeout_awarded", now)
    ).not.toThrow();
  });

  it("treats an overdue marker as an expired response window", () => {
    expect(isResultResponseWindowExpired({ opponent_response_due_at: futureDue, opponent_response_overdue_at: pastDue }, now)).toBe(true);
  });
});
