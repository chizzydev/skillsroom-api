import { describe, expect, it } from "vitest";
import { completePayoutSchema, reserveRefundsSchema, reserveSettlementSchema } from "./settlementValidator.js";

describe("settlementValidator", () => {
  it("accepts a settlement reservation request", () => {
    const parsed = reserveSettlementSchema.parse({
      match_room_id: "00000000-0000-4000-8000-000000000001",
      notes: "Approved result and funding reviewed."
    });

    expect(parsed.match_room_id).toContain("00000000");
  });

  it("requires a payout reference for payout completion", () => {
    expect(() => completePayoutSchema.parse({ payout_reference: "ok" })).toThrow();
  });

  it("requires a clear refund reason", () => {
    expect(() =>
      reserveRefundsSchema.parse({
        match_room_id: "00000000-0000-4000-8000-000000000001",
        reason: "no"
      })
    ).toThrow();
  });
});
