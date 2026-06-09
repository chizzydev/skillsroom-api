import { describe, expect, it } from "vitest";
import { createMatchRoomSchema, joinMatchRoomSchema, transitionMatchRoomSchema } from "./matchRoomValidator.js";

describe("matchRoomValidator", () => {
  it("accepts a valid closed-beta room request", () => {
    const parsed = createMatchRoomSchema.parse({
      entry_amount_minor: 200000,
      commission_bps: 1000,
      title: "Free Fire quick room"
    });

    expect(parsed).toMatchObject({
      game_slug: "free-fire",
      ruleset_slug: "free-fire-clash-squad-solo-beta",
      entry_amount_minor: 200000
    });
  });

  it("rejects unreasonable entry amounts", () => {
    expect(() =>
      createMatchRoomSchema.parse({
        entry_amount_minor: 10_000_001
      })
    ).toThrow();
  });

  it("requires a clear transition reason", () => {
    expect(() =>
      transitionMatchRoomSchema.parse({
        to_status: "funded",
        reason: "ok"
      })
    ).toThrow();
  });

  it("normalizes join codes", () => {
    expect(joinMatchRoomSchema.parse({ room_code: "sr8k21" })).toEqual({
      room_code: "SR8K21"
    });
  });
});
