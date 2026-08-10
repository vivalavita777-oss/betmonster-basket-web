import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

it("connects frozen rule decisions to Match Detail without a separate Prematch Bets page", () => {
  const source = readFileSync(resolve("src/app/match/[gameId]/page.tsx"), "utf8");
  const exportSource = readFileSync(resolve("src/lib/matchAnalysisExport.ts"), "utf8");
  expect(source).toContain("FrozenRuleDecisionsSection");
  expect(source).toContain("prematch_bets");
  expect(source).toContain("selectDisplayAnalytics");
  expect(exportSource).toContain('snapshot_state === "frozen_prematch"');
  expect(source).not.toContain("<h1>Prematch Bets</h1>");
});
