import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password", () => {
  it("verifies the right password only; every hash has its own salt", async () => {
    const a = await hashPassword("кухня-2026-пароль");
    const b = await hashPassword("кухня-2026-пароль");
    expect(a).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(a).not.toBe(b);
    expect(await verifyPassword("кухня-2026-пароль", a)).toBe(true);
    expect(await verifyPassword("кухня-2026-парол", a)).toBe(false);
    expect(await verifyPassword("x", "not-a-hash")).toBe(false);
  });
});
