import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

it("keeps Match Detail source byte-for-byte unchanged",()=>{
  const source=readFileSync(resolve("src/app/match/[gameId]/page.tsx"));
  expect(createHash("sha256").update(source).digest("hex")).toBe("54be5c758ea37070b2696604216fb732fe9a0bf9708351b5c4181b798b0049b1");
  expect(source.toString()).not.toContain("Prematch Bets");
});
