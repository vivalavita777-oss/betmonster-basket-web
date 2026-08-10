import {
  frozenRecommendations,
  prematchBetRecommendations,
  serverApiGet,
  type PrematchBetItem,
  type RecommendationsResponse,
} from "@/lib/api";
import { asObject } from "@/lib/matchUtils";
import type {
  ApiObject,
  FrozenPrematchResponse,
  LiveResponse,
  MatchAnalyticsResponse,
  MatchDetailResponse,
  MatchPageResponse,
  PostgameResponse,
  PrematchResponse,
  SignalResponse,
} from "@/lib/matchTypes";

export const FULL_EXPORT_SECTIONS = "prematch,analytics,frozen,recommendations,signals,postgame,prematch_bets";

const emptyPrematch: PrematchResponse = { available: false, data_quality: { reason: "prematch_unavailable" } };
const emptyPostgame: PostgameResponse = { available: false };
const emptyRecommendations: RecommendationsResponse = { count: 0, limit: 0, offset: 0, cohorts: [], items: [] };
const emptyFrozen: FrozenPrematchResponse = { available: false, source: "fallback_ledger", partial: true, items: [] };
const emptyAnalytics: MatchAnalyticsResponse = { version: "match_analytics_v2", markets: {}, team_profiles: {}, player_profiles: [], player_props: [], period_profiles: {}, lineups: {}, data_quality: { overall: "partial", missing_blocks: ["analytics"] } };

export function initialLive(match: MatchDetailResponse): LiveResponse {
  return {
    game_id: match.game_id,
    available: false,
    status: match.status,
    score: match.score || { home: match.home_score, away: match.away_score },
    data_quality: { state: "client_live_fetch_pending" },
  };
}

export function isAfterTipoffStatus(status?: string | null): boolean {
  return ["live", "inprogress", "in_progress", "playing", "finished", "final", "closed"].includes(String(status || "").toLowerCase());
}

export function selectDisplayAnalytics(match: MatchDetailResponse, current: MatchAnalyticsResponse, frozen: FrozenPrematchResponse): MatchAnalyticsResponse {
  const frozenAnalytics = asObject(frozen.analytics_v2 || frozen.analytics) as MatchAnalyticsResponse;
  const afterTipoff = isAfterTipoffStatus(match.status);
  if (afterTipoff) {
    const guard = asObject(asObject(current.data_quality).sources).frozen_leakage_guard;
    if (current.snapshot_state === "frozen_prematch" && asObject(guard).status === "ok") return current;
    if (Object.keys(frozenAnalytics).length) return { ...frozenAnalytics, data_quality: frozenAnalytics.data_quality || frozen.data_quality };
    if (Object.keys(asObject(current)).length) {
      return {
        ...current,
        snapshot_state: "current_analytics_fallback",
        data_quality: {
          ...asObject(current.data_quality), overall: "partial",
          sources: { ...asObject(asObject(current.data_quality).sources), frozen_snapshot: { status: "missing" }, analytics_fallback: { status: "current_after_tipoff" } },
          missing_blocks: Array.from(new Set([...(Array.isArray(asObject(current.data_quality).missing_blocks) ? asObject(current.data_quality).missing_blocks as string[] : []), "frozen_analytics_v2"])),
        },
      };
    }
    return { ...emptyAnalytics, data_quality: { overall: "partial", sources: { frozen_snapshot: { status: frozen.available ? (frozen.partial ? "partial" : "frozen") : "missing" } }, missing_blocks: ["frozen_analytics_v2"] } };
  }
  return Object.keys(asObject(current)).length ? current : (Object.keys(frozenAnalytics).length ? frozenAnalytics : current);
}

export function buildMatchAnalysisExportV2(
  pageData: MatchPageResponse,
  activeTab = "full",
  exportedAt = new Date().toISOString(),
  authoritativeLive?: LiveResponse | null,
): ApiObject {
  const gameId = pageData.game_id;
  const match = pageData.match;
  const prematch = pageData.prematch || emptyPrematch;
  const postgame = pageData.postgame || emptyPostgame;
  const recs = pageData.recommendations || emptyRecommendations;
  const frozen = pageData.frozen || emptyFrozen;
  const analytics = pageData.analytics || emptyAnalytics;
  const prematchBets = pageData.prematch_bets || { game_id: gameId, count: 0, items: [] as PrematchBetItem[] };
  const initialSignals = pageData.signals || { game_id: gameId, available: true, count: 0, reason: "no_public_signals", items: [] } as SignalResponse;
  const displayAnalytics = selectDisplayAnalytics(match, analytics, frozen);

  return {
    schema_version: "match_analysis_export_v2",
    exported_at: exportedAt,
    game_id: match.game_id,
    league: match.league,
    game_date: match.game_date,
    status: match.status,
    home_team: match.home_team,
    away_team: match.away_team,
    match,
    current_prematch: prematch,
    postgame_latest: postgame,
    recommendations_latest: recs,
    frozen_prematch: frozen,
    analytics: displayAnalytics,
    signals_latest: initialSignals,
    frozen_rule_decisions: prematchBets,
    // The browser polls this exact backend resource. The export route uses it
    // once at generation time and falls back only when Redis/live data is absent.
    live_latest: authoritativeLive?.available ? authoritativeLive : initialLive(match),
    projection_matrix: displayAnalytics.projection_matrix,
    hit_rates: displayAnalytics.hit_rates,
    recommendation_candidates: displayAnalytics.recommendation_candidates,
    published_recommendations: recs.items,
    source_conflicts: displayAnalytics.source_conflicts,
    roster_integrity: displayAnalytics.roster_integrity,
    source_timestamps: {
      line_updated_at: match.source_updates?.line?.updated_at,
      roster_updated_at: match.source_updates?.roster?.updated_at,
      calculated_at: displayAnalytics.calculated_at,
      roster_as_of: displayAnalytics.roster_as_of,
      tipoff_at: displayAnalytics.tipoff_at,
      frozen_snapshot_at: frozen.snapshot_at,
    },
    ai_context: { purpose: "Basket Monster match center evaluation", note: `Lazy export for active tab: ${activeTab}. Included API sections: ${pageData.included.join(", ")}.` },
  };
}

export function buildMatchAnalysisExportV2Compact(pageData: MatchPageResponse, exportedAt = new Date().toISOString()): ApiObject {
  const match = pageData.match;
  const frozen = pageData.frozen || emptyFrozen;
  const analytics = pageData.analytics || emptyAnalytics;
  const displayAnalytics = selectDisplayAnalytics(match, analytics, frozen);
  const recs = pageData.recommendations || emptyRecommendations;
  return {
    schema_version: "match_analysis_export_v2_compact",
    exported_at: exportedAt,
    game_id: match.game_id,
    league: match.league,
    status: match.status,
    teams: { home: match.home_team, away: match.away_team },
    projection_matrix: displayAnalytics.projection_matrix,
    recommendation_candidates: displayAnalytics.recommendation_candidates,
    published_recommendations: recs.items,
    source_conflicts: displayAnalytics.source_conflicts,
    roster_integrity: displayAnalytics.roster_integrity,
    data_quality: displayAnalytics.data_quality,
  };
}

export async function getCurrentMatchAnalysisExportV2(gameId: string, compact = false): Promise<ApiObject> {
  const [pageData, live] = await Promise.all([
    serverApiGet<MatchPageResponse>(
      `/api/v1/public/basket/matches/${encodeURIComponent(gameId)}/page?sections=${encodeURIComponent(FULL_EXPORT_SECTIONS)}`,
    ),
    serverApiGet<LiveResponse>(`/api/v1/public/basket/matches/${encodeURIComponent(gameId)}/live`).catch(() => null),
  ]);
  return compact ? buildMatchAnalysisExportV2Compact(pageData) : buildMatchAnalysisExportV2(pageData, "full", new Date().toISOString(), live);
}

export function frozenDecisionPreview(pageData: MatchPageResponse): Array<Record<string, unknown>> {
  const frozen = pageData.frozen || emptyFrozen;
  const rows = pageData.prematch_bets?.items || [];
  return [...frozenRecommendations(frozen), ...prematchBetRecommendations(rows)];
}
