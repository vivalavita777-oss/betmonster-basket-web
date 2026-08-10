import type { FrozenPrematchResponse } from "./matchTypes";

export type { FrozenPrematchResponse } from "./matchTypes";

export type MatchItem = {
  game_id: string;
  league?: string | null;
  game_date?: string | null;
  home_team?: string | null;
  away_team?: string | null;
  status?: string | null;
  public_status?: string | null;
  home_score?: number | null;
  away_score?: number | null;
  has_live?: boolean;
  has_signals?: boolean;
  calculation_source?: string | null;
  roster_state?: string | null;
  best_public_signal?: { market?: string | null; selection?: string | null; status?: string | null } | null;
  prematch_bets_summary?: PrematchBetsSummary;
  source_updates?: MatchSourceUpdates;
  market_summary?: MatchMarketSummary;
};

export type PrematchBetPreview = { rule_code?: string; market?: string; final_selection?: string; line?: number | null; odds?: number | null; decision_status?: string; stage?: string; is_primary?: boolean };
export type PrematchBetsSummary = { count: number; primary?: PrematchBetPreview | null; items_preview: PrematchBetPreview[]; remaining_count: number; has_play: boolean; has_watch: boolean; has_blocked: boolean };
export type MatchSourceUpdates = { calculated_at_utc?: string | null; line_updated_at_utc?: string | null; roster_updated_at_utc?: string | null; line_stale_after_seconds?: number; roster_stale_after_seconds?: number };
export type MatchMarketSummary = {
  moneyline?: { home_odds?: number | null; away_odds?: number | null };
  spread?: { home_line?: number | null; away_line?: number | null; home_odds?: number | null; away_odds?: number | null; m4_margin?: number | null };
  total?: { line?: number | null; over_odds?: number | null; under_odds?: number | null; m2?: number | null; m4?: number | null };
  it_home?: { line?: number | null; consensus?: number | null };
  it_away?: { line?: number | null; consensus?: number | null };
  extra?: { market?: string | null; line?: number | null; projection?: number | null };
};

export type PrematchBetItem = {
  signal_id: string; parent_signal_id?: string | null; game_id: string; league: string; tipoff_at_utc: string;
  home_team?: string | null; away_team?: string | null; ruleset_version: string; rule_code: string; stage: string;
  decision_status: string; market: string; side?: string | null; selection?: string | null; raw_selection?: string | null; final_selection?: string | null;
  line?: number | null; odds?: number | null; projection?: number | null; edge?: number | null; raw_edge?: number | null; stake_units: number;
  is_primary: boolean; correlation_status: string; metrics_eligible: boolean; cohort: string; calculation_revision: string;
  is_performance_signal?: boolean; signal_lifecycle_status?: string | null;
  calculated_at_utc: string; line_updated_at_utc?: string | null; roster_updated_at_utc?: string | null; snapshot_created_at_utc: string;
  evidence_json?: Record<string, unknown>; result_status?: string | null; home_score?: number | null; away_score?: number | null;
  actual_market_value?: number | null; profit_units?: number | null; settlement_evidence_json?: Record<string, unknown>;
  fact_result_status?: string | null; fact_market_value?: number | null;
  game_status?: string | null; official_stake_units?: number | null; revision_count?: number; confirmation_status?: string | null;
  is_official_bet?: boolean; operational_decision_status?: string | null; research_decision_status?: string | null;
  bet_status?: "OFFICIAL_BET"|"NOT_STAKED"; not_staked_reason?: string | null;
  research_timing?: string | null; research_stake_units?: number | null; research_profit_units?: number | null;
  research_is_primary?: boolean; research_correlation_status?: string | null;
  stage_history?: Array<{ signal_id?: string; stage: string; decision_status: string; final_selection?: string | null; line?: number | null; projection?: number | null; edge?: number | null; calculated_at_utc?: string | null }>;
};
export type PrematchBetsResponse = {
  filters: Record<string, unknown>;
  summary: { signals_total: number; bets_total: number; metrics_eligible: number; settled: number; wins: number; losses: number; pushes: number; win_rate?: number | null; profit_units?: number | null; roi?: number | null; missing_odds: number; pending: number; period_from?: string | null; period_to?: string | null; official_period_from?: string | null; official_period_to?: string | null; summary_kind?: "official_operational"|"hypothetical_research" };
  items: PrematchBetItem[];
  pagination: { page: number; page_size: number; total: number; pages: number };
};

export type MatchListResponse = { date: string; league?: string | null; count: number; items: MatchItem[] };

export type RecommendationItem = {
  recommendation_key?: string | null;
  game_id?: string | null;
  date?: string | null;
  league?: string | null;
  competition?: string | null;
  gender?: string | null;
  home_team?: string | null;
  away_team?: string | null;
  market?: string | null;
  pick?: string | null;
  line?: number | null;
  odds?: number | null;
  model_projection?: number | null;
  edge?: number | null;
  status?: string | null;
  confidence?: string | null;
  calculation_source?: string | null;
  calculation_revision?: string | null;
  roster_state?: string | null;
  cohort?: string | null;
  actual_value?: number | null;
  result_status?: string | null;
  profit_1u?: number | null;
};

export type RecommendationsResponse = {
  count: number;
  limit: number;
  offset: number;
  cohorts: string[];
  items: RecommendationItem[];
};

export type PerformanceMetrics = {
  recommendations: number;
  settled: number;
  open: number;
  wins: number;
  losses: number;
  pushes: number;
  void: number;
  win_rate: number | null;
  profit_1u: number;
  roi: number | null;
  avg_odds: number | null;
  avg_edge: number | null;
  median_edge: number | null;
};

const BACKEND_PREFIX = "/api/backend";
const SERVER_API_BASE = process.env.BASKET_API_INTERNAL_URL || "http://127.0.0.1:8010";

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${BACKEND_PREFIX}${path}`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return response.json() as Promise<T>;
}

export async function serverApiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${SERVER_API_BASE}${path}`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return response.json() as Promise<T>;
}

export function frozenRecommendations(frozen: FrozenPrematchResponse): RecommendationItem[] {
  return frozen.items ?? frozen.site_recommendations?.top_candidates ?? [];
}

export function prematchBetRecommendations(items: PrematchBetItem[]): RecommendationItem[] {
  return items
    .filter((item) => item.is_performance_signal && ["PLAY", "PLAY_HIGH"].includes(item.decision_status))
    .map((item) => ({
      recommendation_key: `frozen-rule:${item.signal_id}`,
      game_id: item.game_id,
      league: item.league,
      home_team: item.home_team,
      away_team: item.away_team,
      market: item.market,
      pick: item.final_selection || item.selection,
      line: item.line,
      odds: item.odds,
      model_projection: item.projection,
      edge: item.edge,
      status: item.decision_status,
      confidence: item.decision_status === "PLAY_HIGH" ? "high" : "standard",
      calculation_source: item.stage,
      calculation_revision: item.calculation_revision,
      cohort: item.cohort,
      actual_value: item.actual_market_value,
      result_status: item.result_status,
      profit_1u: item.profit_units,
    }));
}

export function frozenBadgeLabel(frozen: FrozenPrematchResponse, matchStatus?: string | null): string {
  const status = String(matchStatus || "").toLowerCase();
  const afterTipoff = ["live", "inprogress", "in_progress", "playing", "finished", "final", "closed"].includes(status);
  if (!afterTipoff) return "CURRENT PREMATCH";
  if (frozen.source === "snapshot_store" && frozen.analytics_v2_available !== false && !frozen.partial) return "FROZEN PREMATCH";
  if (frozen.source === "snapshot_store") return "FROZEN PARTIAL";
  return "FROZEN PARTIAL";
}

export function formatPct(value: number | null | undefined): string {
  return value == null ? "-" : `${(value * 100).toFixed(1)}%`;
}

export function formatNum(value: number | null | undefined, digits = 1): string {
  return value == null ? "-" : value.toFixed(digits);
}
