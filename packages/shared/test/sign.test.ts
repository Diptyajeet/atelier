import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { checkBody, hmac, makeToken, readEnv, readToken, sameText, signBody } from "../src/index.ts";

const NOW = Date.UTC(2026, 11, 24);
const SECOND = 1000;

describe("signatures", () => {
  it("follows the published HMAC-SHA-256 example", async () => {
    // RFC 4231, test case 2.
    expect(await hmac("Jefe", "what do ya want for nothing?")).toBe(
      "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
    );
  });

  it("compares any two texts correctly", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), fc.string({ unit: "binary" }), (a, b) => {
        expect(sameText(a, a)).toBe(true);
        expect(sameText(a, `${a}x`)).toBe(false);
        expect(sameText(a, b)).toBe(a === b);
      }),
    );
  });

  it("accepts the exact body for five minutes, and nothing else", async () => {
    const header = await signBody("secret", '{"a":1}', NOW);
    const check = (body: string, secret = "secret", at = NOW, h: string | null = header) =>
      checkBody(secret, body, h, at);
    expect(await check('{"a":1}')).toBe(true);
    expect(await check('{"a":1}', "secret", NOW + 299 * SECOND)).toBe(true);
    expect(await check('{"a":1}', "secret", NOW + 301 * SECOND)).toBe(false);
    expect(await check('{"a":1}', "secret", NOW - 301 * SECOND)).toBe(false);
    expect(await check('{ "a":1}')).toBe(false);
    expect(await check('{"a":1}', "other")).toBe(false);
    // The time is signed too, so an old message cannot be made new again.
    expect(await check('{"a":1}', "secret", NOW, header.replace(/t=\d+/, `t=${NOW / SECOND + 60}`))).toBe(false);
    for (const bad of [null, "", "t=1", "v1=abc", `${header},v1=${"0".repeat(64)}`])
      expect(await check('{"a":1}', "secret", NOW, bad)).toBe(false);
  });
});

describe("passes", () => {
  it("gives back what was put in, in any language", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ unit: "grapheme" }), async (name) => {
        const token = await makeToken("secret", "room", { name }, 60, NOW);
        expect(await readToken("secret", "room", token, NOW)).toMatchObject({ name });
      }),
      { numRuns: 40 },
    );
  });

  it("ends on time and works for one purpose and one secret only", async () => {
    const token = await makeToken("secret", "room", { role: "view" }, 60, NOW);
    const read = (t = token, purpose = "room", secret = "secret", at = NOW) => readToken(secret, purpose, t, at);
    expect(await read(token, "room", "secret", NOW + 59 * SECOND)).not.toBeNull();
    expect(await read(token, "room", "secret", NOW + 60 * SECOND)).toBeNull();
    expect(await read(token, "upload")).toBeNull();
    expect(await read(token, "room", "other")).toBeNull();
    for (const bad of ["", ".", "a.b", `${token}.x`]) expect(await read(bad)).toBeNull();
  });

  it("cannot be changed or stretched by whoever holds it", async () => {
    const [body, signature] = (await makeToken("secret", "room", { role: "view" }, 60, NOW)).split(".");
    const raised = JSON.parse(atob(body!)) as Record<string, unknown>;
    const forged = btoa(JSON.stringify({ ...raised, role: "owner", e: raised.e as number })).replaceAll("=", "");
    expect(await readToken("secret", "room", `${forged}.${signature}`, NOW)).toBeNull();
    // Even the owner of a signature cannot name another purpose in the claims.
    const own = await makeToken("secret", "room", { p: "upload", e: 9e12 }, 60, NOW);
    expect(await readToken("secret", "room", own, NOW + 61 * SECOND)).toBeNull();
  });
});

describe("settings", () => {
  it("names every wrong setting at once, without its value", () => {
    const read = () => readEnv({ A: z.string(), B: z.url(), C: z.string().default("c") }, { A: "", B: "my-secret" });
    expect(read).toThrow(/- A: [^]*- B: /);
    expect(read).not.toThrow(/my-secret/);
    expect(readEnv({ C: z.string().default("c") }, { C: "" })).toEqual({ C: "c" });
  });
});
