import { describe, expect, it } from "vitest";
import { upsertGameAccountSchema, upsertProfileSchema } from "./profileValidator.js";

describe("profileValidator", () => {
  it("accepts a complete player profile payload", () => {
    const parsed = upsertProfileSchema.parse({
      username: "RexCOD_01",
      display_name: "Rex COD",
      age_confirmed: true
    });

    expect(parsed).toMatchObject({
      username: "RexCOD_01",
      region: "NG",
      timezone: "Africa/Lagos"
    });
  });

  it("rejects unsafe username characters", () => {
    expect(() => upsertProfileSchema.parse({ username: "bad name!" })).toThrow();
  });

  it("accepts a COD Mobile account payload", () => {
    const parsed = upsertGameAccountSchema.parse({
      handle: "RexCOD#992"
    });

    expect(parsed).toMatchObject({
      game_slug: "cod-mobile",
      platform: "mobile",
      is_primary: true
    });
  });
});
