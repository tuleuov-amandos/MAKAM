import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

describe("parseServerEnv", () => {
  it("accepts an empty environment (database not connected yet)", () => {
    expect(parseServerEnv({})).toEqual({});
  });

  it("accepts PostgreSQL connection strings", () => {
    const env = parseServerEnv({
      DATABASE_URL: "postgresql://u:p@host-pooler.example.com/db?sslmode=require",
      DIRECT_URL: "postgresql://u:p@host.example.com/db?sslmode=require",
    });
    expect(env.DATABASE_URL).toContain("pooler");
  });

  it("treats empty strings as unset", () => {
    expect(parseServerEnv({ DATABASE_URL: "" }).DATABASE_URL).toBeUndefined();
  });

  it("rejects a non-PostgreSQL DATABASE_URL", () => {
    expect(() => parseServerEnv({ DATABASE_URL: "mysql://u:p@h/db" })).toThrow(/DATABASE_URL/);
  });

  it("rejects a short AUTH_SECRET", () => {
    expect(() => parseServerEnv({ AUTH_SECRET: "too-short" })).toThrow(/AUTH_SECRET/);
  });

  it("never includes secret values in the error message", () => {
    const secret = "mysql://user:SuperSecretPassword@h/db";
    try {
      parseServerEnv({ DATABASE_URL: secret });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain("SuperSecretPassword");
    }
  });
});
