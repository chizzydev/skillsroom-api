import { describe, expect, it } from "vitest";
import { createStepUpToken, verifyStepUpToken } from "./adminStepUpService.js";

const admin = {
  id: "admin-1",
  role: "admin" as const,
  status: "active" as const,
  email: "admin@example.com"
};

describe("adminStepUpService", () => {
  it("verifies a fresh step-up token", () => {
    const token = createStepUpToken(admin);
    expect(() => verifyStepUpToken(admin, token)).not.toThrow();
  });

  it("rejects a token signed for another admin", () => {
    const token = createStepUpToken(admin);
    expect(() => verifyStepUpToken({ ...admin, id: "admin-2" }, token)).toThrow("invalid");
  });
});
