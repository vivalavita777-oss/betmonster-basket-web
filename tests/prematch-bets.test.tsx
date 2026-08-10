import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {apiGet}=vi.hoisted(()=>({apiGet:vi.fn()}));
vi.mock("@/lib/api",async()=>{const actual=await vi.importActual<object>("@/lib/api");return {...actual,apiGet}});
import { PrematchBets } from "@/components/PrematchBets";

const response={filters:{league:"WNBA"},summary:{signals_total:3,bets_total:2,metrics_eligible:2,settled:2,wins:1,losses:1,pushes:0,win_rate:.5,profit_units:.4,roi:.2,missing_odds:0,pending:1,period_from:"2026-07-31T18:00:00Z",period_to:"2026-08-10T02:00:00Z",official_period_from:"2026-07-31T18:00:00Z",official_period_to:"2026-08-09T23:00:00Z"},items:[{signal_id:"s1",game_id:"g1",league:"WNBA",tipoff_at_utc:"2026-07-31T18:00:00Z",home_team:"Chicago Sky",away_team:"Connecticut Sun",ruleset_version:"v0.1",rule_code:"WNBA_2PM_HOME_LINE_OVER",stage:"EXP",decision_status:"PLAY_HIGH",market:"2PM_HOME",raw_selection:"OVER",final_selection:"OVER",line:24.5,odds:1.9,projection:25.3,edge:.8,stake_units:1.5,is_primary:true,is_official_bet:true,official_stake_units:1.5,bet_status:"OFFICIAL_BET",correlation_status:"PRIMARY",metrics_eligible:true,cohort:"FORWARD_CAPTURED",calculation_revision:"abcdef123456789",calculated_at_utc:"2026-07-31T17:00:00Z",line_updated_at_utc:"2026-07-31T16:00:00Z",snapshot_created_at_utc:"2026-07-31T17:01:00Z",result_status:"WIN",profit_units:1.35}],pagination:{page:1,page_size:50,total:1,pages:1}};

describe("Prematch Bets",()=>{
  beforeEach(()=>apiGet.mockReset().mockResolvedValue(response));
  it("renders backend KPIs, date groups and evidence drawer",async()=>{
    render(<PrematchBets/>);expect(await screen.findByText("50.0%")).toBeTruthy();expect(screen.getByText("Official Bets / Decision Rows")).toBeTruthy();expect(screen.getByText("2 / 3")).toBeTruthy();expect(screen.getByText("2026-07-31")).toBeTruthy();expect(screen.getByText("2026-07-31 to 2026-08-10")).toBeTruthy();expect(screen.getByText("OFFICIAL BET")).toBeTruthy();expect(screen.getByText("Chicago Sky vs Connecticut Sun")).toBeTruthy();
    fireEvent.click(screen.getByText("Chicago Sky vs Connecticut Sun"));expect(screen.getByLabelText("Signal evidence")).toBeTruthy();expect(screen.getByText("Rule evidence")).toBeTruthy();
  });
  it("sends filters to API and resets them",async()=>{
    render(<PrematchBets/>);await screen.findByText("50.0%");fireEvent.change(screen.getByLabelText("market"),{target:{value:"2PM_HOME"}});fireEvent.click(screen.getByText("Apply filters"));
    await waitFor(()=>expect(apiGet.mock.calls.some(([path])=>String(path).includes("market=2PM_HOME"))).toBe(true));fireEvent.click(screen.getByText("Reset filters"));
    await waitFor(()=>expect((screen.getByLabelText("market") as HTMLSelectElement).value).toBe(""));
  });
  it("switches from canonical current decisions to immutable history",async()=>{
    render(<PrematchBets/>);await screen.findByText("50.0%");
    expect(screen.getByText("Current decisions").className).toContain("active");
    fireEvent.click(screen.getByText("Revision history"));
    await waitFor(()=>expect(apiGet.mock.calls.some(([path])=>String(path).includes("view=history"))).toBe(true));
  });
  it("switches KPI and API scope to research replay",async()=>{
    render(<PrematchBets/>);await screen.findByText("50.0%");fireEvent.click(screen.getByText("Research replay"));
    await waitFor(()=>expect(apiGet.mock.calls.some(([path])=>String(path).includes("scope=research"))).toBe(true));
    expect(screen.getByText("Would Win / Loss")).toBeTruthy();expect(screen.getByText("Candidates / Rows")).toBeTruthy();
  });
  it("offers official-only PLAY_HIGH views separately from evaluation history",async()=>{
    render(<PrematchBets/>);await screen.findByText("50.0%");fireEvent.click(screen.getByText("CONF official PLAY HIGH"));
    await waitFor(()=>expect(apiGet.mock.calls.some(([path])=>String(path).includes("view=history")&&String(path).includes("stage=CONF")&&String(path).includes("decision_status=PLAY_HIGH")&&String(path).includes("bet_status=official"))).toBe(true));
    fireEvent.click(screen.getByText("Official bets"));
    await waitFor(()=>expect(apiGet.mock.calls.some(([path])=>String(path).includes("decision_status=PLAY%2CPLAY_HIGH")&&String(path).includes("bet_status=official"))).toBe(true));
    fireEvent.click(screen.getByText("All PLAY HIGH evaluations"));
    await waitFor(()=>expect(apiGet.mock.calls.some(([path])=>String(path).includes("decision_status=PLAY_HIGH")&&!String(path).includes("bet_status=official"))).toBe(true));
  });
});
