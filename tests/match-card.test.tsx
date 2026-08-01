import { render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it } from "vitest";

import { MatchCard, normalizeMatchStatus, sourceLabel } from "@/components/MatchCard";
import { MatchItem } from "@/lib/api";

const baseMatch: MatchItem = {
  game_id: "game-1",
  league: "NBL1 South Women",
  game_date: "2026-07-18T18:30:00-04:00",
  home_team: "Home Team",
  away_team: "Away Team",
  public_status: "scheduled",
};

describe("MatchCard", () => {
  it("normalizes live status above public status", () => {
    expect(normalizeMatchStatus({ ...baseMatch, has_live: true, public_status: "finished" })).toBe("LIVE");
  });

  it("renders EXP/CONF source badge text", () => {
    expect(sourceLabel({ ...baseMatch, calculation_source: "conf", roster_state: "confirmed" })).toBe("CONF / CONFIRMED");
    render(<MatchCard match={{ ...baseMatch, calculation_source: "exp" }} />);
    expect(screen.getByText("EXP")).toBeTruthy();
  });

  it("renders the compact market, odds, at most two frozen chips and freshness", () => {
    render(<MatchCard match={{...baseMatch,calculation_source:"exp",market_summary:{moneyline:{home_odds:1.56,away_odds:2.42},spread:{home_line:-4.5,home_odds:1.95,m4_margin:6.7},total:{line:177.5,over_odds:1.87,under_odds:1.93,m2:175.1,m4:168.6},it_home:{line:91.5,consensus:89.6},it_away:{line:86.5,consensus:82.35},extra:{market:"2PM",line:49.5,projection:52.4}},prematch_bets_summary:{count:5,primary:null,items_preview:[{rule_code:"r1",market:"2PM_HOME",final_selection:"OVER",line:21.5,decision_status:"PLAY_HIGH",stage:"EXP",is_primary:true},{rule_code:"r2",market:"MAIN_HCP",final_selection:"HOME",line:-4.5,decision_status:"WATCH_PENDING_CONF",stage:"EXP"}],remaining_count:3,has_play:true,has_watch:true,has_blocked:false},source_updates:{calculated_at_utc:"2026-07-31T18:06:00Z",line_updated_at_utc:"2026-07-31T15:13:00Z",roster_updated_at_utc:"2026-07-31T15:05:00Z",line_stale_after_seconds:999999999,roster_stale_after_seconds:999999999}}}/>);
    expect(screen.getByText("1.56")).toBeTruthy();expect(screen.getByText("TOTAL")).toBeTruthy();expect(screen.getByText("IT HOME")).toBeTruthy();
    expect(screen.getAllByText(/PLAY HIGH|WATCH CONF/)).toHaveLength(2);expect(screen.getByText("+3 more")).toBeTruthy();expect(screen.getByText(/Calc/)).toBeTruthy();
    expect(screen.getByText("SCHEDULED").className).toContain("scheduled");
  });
});
