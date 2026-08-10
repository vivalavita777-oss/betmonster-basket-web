import { describe, expect, it } from "vitest";

import { buildMatchAnalysisExportV2, buildMatchAnalysisExportV2Compact } from "@/lib/matchAnalysisExport";
import type { MatchPageResponse } from "@/lib/matchTypes";

function pageFixture(): MatchPageResponse {
  return {
    version: "match_page_v1",
    game_id: "1022600243",
    included: ["analytics", "frozen", "prematch", "prematch_bets", "recommendations", "signals"],
    match: { game_id: "1022600243", league: "WNBA", game_date: "2026-08-10T23:00:00Z", status: "scheduled", home_team: "Atlanta Dream", away_team: "Toronto Tempo" },
    prematch: { available: true },
    analytics: {
      calculation_revision: "rev-1",
      projection_matrix: { rows: [{ market: "MAIN_TOTAL", projection: 177.5 }] },
      roster_integrity: { status: "ok", unresolved_player_ids: [], players: [{ player_id: "1642801", team: "ATL" }] },
      source_conflicts: [],
      recommendation_candidates: [],
      data_quality: { overall: "ok" },
    },
    frozen: { available: true, source: "snapshot_store", partial: false, items: [] },
    recommendations: { count: 0, limit: 0, offset: 0, cohorts: [], items: [] },
    signals: { game_id: "1022600243", available: true, count: 0, items: [] },
    prematch_bets: {
      game_id: "1022600243", count: 2, items: [
        { signal_id: "primary", game_id: "1022600243", league: "WNBA", tipoff_at_utc: "2026-08-10T23:00:00Z", ruleset_version: "v1", rule_code: "PRIMARY", stage: "CONF", decision_status: "PLAY_HIGH", market: "MAIN_TOTAL", stake_units: 1.5, is_primary: true, correlation_status: "PRIMARY", metrics_eligible: true, cohort: "FORWARD_CAPTURED", calculation_revision: "rev-1", calculated_at_utc: "2026-08-10T20:00:00Z", snapshot_created_at_utc: "2026-08-10T20:00:00Z", is_performance_signal: true },
        { signal_id: "suppressed", game_id: "1022600243", league: "WNBA", tipoff_at_utc: "2026-08-10T23:00:00Z", ruleset_version: "v1", rule_code: "ALTERNATIVE", stage: "CONF", decision_status: "PLAY", market: "2PM_TOTAL", stake_units: 0, is_primary: false, correlation_status: "CORRELATION_SUPPRESSED", metrics_eligible: false, cohort: "FORWARD_CAPTURED", calculation_revision: "rev-1", calculated_at_utc: "2026-08-10T20:00:00Z", snapshot_created_at_utc: "2026-08-10T20:00:00Z", is_performance_signal: false },
      ],
    },
  };
}

describe("match_analysis_export_v2", () => {
  it("uses the same FULL builder for a page download and the internal current route", () => {
    const page = pageFixture();
    const full = buildMatchAnalysisExportV2(page, "full", "2026-08-10T20:00:00Z");
    expect(full.schema_version).toBe("match_analysis_export_v2");
    expect(full.game_id).toBe("1022600243");
    expect(full.analytics).toBe(page.analytics);
    expect(full.frozen_rule_decisions).toBe(page.prematch_bets);
    expect(full.roster_integrity).toEqual({ status: "ok", unresolved_player_ids: [], players: [{ player_id: "1642801", team: "ATL" }] });
  });

  it("keeps primary official and correlation-suppressed ledger decisions distinct", () => {
    const full = buildMatchAnalysisExportV2(pageFixture(), "full", "2026-08-10T20:00:00Z");
    const decisions = (full.frozen_rule_decisions as { items: Array<{ is_primary: boolean; correlation_status: string; stake_units: number }> }).items;
    expect(decisions[0]).toMatchObject({ is_primary: true, correlation_status: "PRIMARY", stake_units: 1.5 });
    expect(decisions[1]).toMatchObject({ is_primary: false, correlation_status: "CORRELATION_SUPPRESSED", stake_units: 0 });
  });

  it("has an optional compact v2 representation without changing FULL semantics", () => {
    const compact = buildMatchAnalysisExportV2Compact(pageFixture(), "2026-08-10T20:00:00Z");
    expect(compact.schema_version).toBe("match_analysis_export_v2_compact");
    expect(compact.game_id).toBe("1022600243");
  });

  it("uses the authoritative live payload when available and otherwise keeps the scheduled fallback", () => {
    const page = pageFixture();
    const scheduled = buildMatchAnalysisExportV2(page, "full", "2026-08-10T20:00:00Z");
    const live = buildMatchAnalysisExportV2(page, "full", "2026-08-10T20:00:00Z", {
      game_id: "1022600243",
      available: true,
      status: "live",
      score: { home: 21, away: 18 },
      clock: { period: "Q1", timer: "07:42" },
      quarter_scores: [{ period: "Q1", home: 21, away: 18 }],
      live_projection: { total: 169.5 },
    });
    expect((scheduled.live_latest as { available: boolean }).available).toBe(false);
    expect(live.live_latest).toMatchObject({ available: true, status: "live", score: { home: 21, away: 18 }, clock: { period: "Q1", timer: "07:42" } });
  });
});
