"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import useSWR from "swr";

import { apiGet, formatNum, type RecommendationItem, type RecommendationsResponse } from "@/lib/api";
import {
  asNumber,
  buildResultComparison,
  effectiveMatchStatus,
  heuristicBadges,
  isSettlementComplete,
  isFinishedStatus,
  isLiveStatus,
  normalizeLiveMarkets,
  normalizeLiveShots,
  signalKey,
} from "@/lib/matchUtils";
import type { LiveResponse, MatchDetailResponse, PostgameResponse, SignalResponse } from "@/lib/matchTypes";
import { StatusPill } from "../StatusPill";

const fetcher = <T,>(path: string) => apiGet<T>(path);
const MAX_SETTLEMENT_ATTEMPTS = 12;

type LiveMatchContextValue = {
  gameId: string;
  initialStatus?: string | null;
  live: LiveResponse;
  liveError: unknown;
  signals: SignalResponse;
  signalsError: unknown;
  retrySignals: () => void;
  status: string | null;
  interval: number;
};

const LiveMatchContext = createContext<LiveMatchContextValue | null>(null);

export function LiveMatchProvider({
  gameId,
  initialLive,
  initialSignals,
  initialStatus,
  children,
}: {
  gameId: string;
  initialLive: LiveResponse;
  initialSignals: SignalResponse;
  initialStatus?: string | null;
  children: ReactNode;
}) {
  const initialEffectiveStatus = effectiveMatchStatus(initialStatus, initialLive.status);
  const [livePollMs, setLivePollMs] = useState(pollInterval(initialEffectiveStatus));
  const liveState = useSWR<LiveResponse>(`/api/v1/public/basket/matches/${gameId}/live`, fetcher, {
    fallbackData: initialLive,
    refreshInterval: livePollMs,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
    dedupingInterval: 0,
    revalidateOnFocus: true,
    revalidateOnMount: initialLive.available !== true,
  });
  const live = liveState.data || initialLive;
  const status = effectiveMatchStatus(initialStatus, live.status);
  const interval = pollInterval(status);
  const signalsState = useSWR<SignalResponse>(isLiveStatus(status) ? `/api/v1/public/basket/matches/${gameId}/signals` : null, fetcher, {
    fallbackData: initialSignals,
    refreshInterval: interval,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
    dedupingInterval: 0,
    revalidateOnFocus: true,
    revalidateOnMount: initialSignals.available === false,
  });

  useEffect(() => {
    setLivePollMs(interval);
  }, [interval]);

  const value = useMemo<LiveMatchContextValue>(() => ({
    gameId,
    initialStatus,
    live,
    liveError: liveState.error,
    signals: signalsState.data || initialSignals,
    signalsError: signalsState.error,
    retrySignals: () => { void signalsState.mutate(); },
    status,
    interval,
  }), [gameId, initialSignals, initialStatus, interval, live, liveState.error, signalsState, signalsState.data, signalsState.error, status]);

  return <LiveMatchContext.Provider value={value}>{children}</LiveMatchContext.Provider>;
}

function useLiveMatchState(): LiveMatchContextValue {
  const value = useContext(LiveMatchContext);
  if (!value) throw new Error("LiveMatchProvider is required");
  return value;
}

function pollInterval(status?: string | null): number {
  if (isFinishedStatus(status)) return 0;
  if (isLiveStatus(status)) return 10000;
  return 60000;
}

export function LiveMatchCenter() {
  const { live, liveError, signals, signalsError, status, interval, initialStatus } = useLiveMatchState();
  const now = Date.now();
  const updatedAt = live.updated_at ? new Date(live.updated_at).getTime() : null;
  const sourceAgeSeconds = updatedAt ? Math.max(0, Math.round((now - updatedAt) / 1000)) : null;
  const stale = sourceAgeSeconds != null && sourceAgeSeconds > Math.max(90, interval / 500);

  return (
    <>
      <section className="panel" id="live-center">
        <div className="panelHeader">
          <h2>Live Center</h2>
          <div className="statusCluster">
            <StatusPill label={isFinishedStatus(status) ? "POLLING STOPPED" : `${interval / 1000}s POLL`} tone="neutral" />
            <StatusPill label={live.available ? "LIVE DATA" : "NO LIVE"} tone={live.available ? "red" : "neutral"} />
          </div>
        </div>
        {liveError ? <div className="stateBox danger">Live data temporarily unavailable. Retrying...</div> : null}
        <div className="telemetryRow">
          <span>Last updated: {live.updated_at || "-"}</span>
          <span>Source age: {sourceAgeSeconds == null ? "-" : `${sourceAgeSeconds}s`}</span>
          {stale ? <strong>Stale warning</strong> : null}
        </div>
        <div className="liveCenterGrid">
          <div className="liveScoreTile">
            <span>{live.clock?.period || live.status || initialStatus || "-"}</span>
            <strong>{live.score?.home ?? "-"} : {live.score?.away ?? "-"}</strong>
            <small>{live.clock?.timer ? `Played ${live.clock.timer}` : "Clock unavailable"}</small>
            {live.quarter_scores?.length ? <small>{live.quarter_scores.map((row) => `${row.period} ${row.home}-${row.away}`).join(" · ")}</small> : null}
          </div>
          <Metric label="Projected total" value={formatNum(asNumber(live.live_projection?.total), 1)} />
          <Metric label="Home live total" value={formatNum(asNumber(live.live_projection?.home_total), 1)} />
          <Metric label="Away live total" value={formatNum(asNumber(live.live_projection?.away_total), 1)} />
        </div>
        <LiveMarketCards live={live} />
        <LiveShotMarkets live={live} signals={signals} sourceAgeSeconds={sourceAgeSeconds} />
        <LivePacePanel live={live} />
        <LiveTeamStatistics live={live} />
      </section>

      <SignalsPanel />
    </>
  );
}

export function MatchHeroScore({ match }: { match: MatchDetailResponse }) {
  const { live, status } = useLiveMatchState();
  const initialScore = match.score || { home: match.home_score, away: match.away_score };
  const dbScoreMissing = initialScore.home == null && initialScore.away == null;
  const useLiveScore = Boolean(
    live.available
    && live.score
    && (isLiveStatus(live.status) || isFinishedStatus(live.status) || dbScoreMissing),
  );
  const score = useLiveScore ? live.score : initialScore;
  const label = isFinishedStatus(status) ? "FINISHED" : useLiveScore ? "LIVE" : (status || "scheduled").toUpperCase();

  return (
    <>
      <div><span>{match.home_team || "Home"}</span><strong>{score?.home ?? "-"}</strong></div>
      <div className="scoreDivider">:</div>
      <div><span>{match.away_team || "Away"}</span><strong>{score?.away ?? "-"}</strong></div>
      <StatusPill label={label} tone={useLiveScore ? "red" : "neutral"} />
    </>
  );
}

export function LiveHeroScore({ match }: { match: MatchDetailResponse }) {
  const { live, status } = useLiveMatchState();
  const initialScore = match.score || { home: match.home_score, away: match.away_score };
  const liveActive = Boolean(live.available && isLiveStatus(status) && live.score);
  const liveFinal = Boolean(live.available && isFinishedStatus(status) && live.score);
  const useLiveSnapshot = liveActive || liveFinal;
  const score = useLiveSnapshot ? live.score : initialScore;
  const periods = useLiveSnapshot && live.quarter_scores?.length ? live.quarter_scores : match.quarter_scores;
  const periodText = (periods || [])
    .map((row) => `${row.home ?? "-"}-${row.away ?? "-"}`)
    .join(" · ");
  const label = isFinishedStatus(status) ? "FINISHED" : liveActive ? "LIVE" : (status || "scheduled").toUpperCase();
  const timer = liveActive ? live.clock?.timer : null;
  const period = liveActive ? live.clock?.period : null;

  return (
    <div className="scoreWrap" aria-live="polite">
      <div className="scoreLineHero">
        <strong>{score?.home ?? "-"} : {score?.away ?? "-"}</strong>
        {periodText ? <span>({periodText})</span> : null}
        {liveActive && (period || timer) ? <span className="liveClockHero">{period || "LIVE"}{timer ? ` · Played ${timer}` : ""}</span> : null}
        <span className={`matchStatusChip status-${label.toLowerCase()}`}>{label}</span>
      </div>
    </div>
  );
}

export function LiveResultComparison({
  initialPostgame,
  match,
  frozenItems,
  ledgerItems,
  initialSignals,
}: {
  initialPostgame: PostgameResponse;
  match: MatchDetailResponse;
  frozenItems: RecommendationItem[];
  ledgerItems: RecommendationItem[];
  initialSignals: SignalResponse;
}) {
  const { gameId, status } = useLiveMatchState();
  const [postgame, setPostgame] = useState(initialPostgame);
  const [settledRecommendations, setSettledRecommendations] = useState<RecommendationItem[]>(ledgerItems);
  const [postgameFetched, setPostgameFetched] = useState(Boolean(initialPostgame.available));
  const [attemptCount, setAttemptCount] = useState(0);
  const [settlementPendingGrace, setSettlementPendingGrace] = useState(false);
  const rows = buildResultComparison(frozenItems, settledRecommendations);
  const settlementComplete = isSettlementComplete(rows);
  const hasPrematchBets = frozenItems.length > 0 || settledRecommendations.length > 0;
  const shouldRetrySettlement = isFinishedStatus(status) && hasPrematchBets && !settlementComplete && attemptCount < MAX_SETTLEMENT_ATTEMPTS;

  useEffect(() => {
    if (!shouldRetrySettlement) return;
    let cancelled = false;
    const timeout = window.setTimeout(async () => {
      try {
        const [postgameResult, recsResult] = await Promise.all([
          apiGet<PostgameResponse>(`/api/v1/public/basket/matches/${gameId}/postgame`),
          apiGet<RecommendationsResponse>(`/api/v1/public/basket/matches/${gameId}/recommendations`),
        ]);
        if (cancelled) return;
        setPostgame(postgameResult);
        setPostgameFetched(Boolean(postgameResult.available));
        setSettledRecommendations(recsResult.items);
      } catch {
        if (cancelled) return;
      } finally {
        if (!cancelled) setAttemptCount((value) => value + 1);
      }
    }, attemptCount === 0 ? 0 : 5000);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [attemptCount, gameId, shouldRetrySettlement]);

  const displayRows = buildResultComparison(frozenItems, settledRecommendations);
  useEffect(() => {
    if (!settlementComplete || attemptCount === 0) return;
    setSettlementPendingGrace(true);
    const timeout = window.setTimeout(() => setSettlementPendingGrace(false), 7000);
    return () => window.clearTimeout(timeout);
  }, [attemptCount, settlementComplete]);

  const badges = heuristicBadges(postgame);
  const liveSignalsSummary = postgame.signals_summary || initialSignals.summary;
  const prematchBetsProfit = settledRecommendations.reduce((sum, item) => sum + (item.profit_1u ?? 0), 0);
  const showPending = hasPrematchBets && (!settlementComplete || settlementPendingGrace);
  return (
    <section className="panel" id="result">
      <div className="panelHeader">
        <h2>Result comparison</h2>
        <div className="statusCluster">
          <StatusPill label={postgame.available ? "FINAL SCORE AVAILABLE" : "PENDING"} tone={postgame.available ? "green" : "neutral"} />
          {hasPrematchBets ? (showPending ? <StatusPill label="PREMATCH BETS PENDING" tone="neutral" /> : <StatusPill label="PREMATCH BETS SETTLED" tone="green" />) : <StatusPill label="NO PREMATCH BETS" tone="neutral" />}
        </div>
      </div>
      <div className="resultGrid">
        <Metric label="Final score" value={`${postgame.final_score?.home ?? match.home_score ?? "-"} : ${postgame.final_score?.away ?? match.away_score ?? "-"}`} />
        <Metric label="Final total" value={formatNum(postgame.final_score?.total, 0)} />
        <Metric label="Prematch Bets P/L" value={`${formatNum(prematchBetsProfit, 2)}u`} />
        <Metric label="Live Signals P/L" value={`${formatNum(liveSignalsSummary?.profit_1u, 2)}u`} />
        <Metric label="Prematch settlement tries" value={String(attemptCount)} />
      </div>
      {postgameFetched && showPending ? <div className="emptyCard">Waiting for settled prematch bet rows.</div> : null}
      {!hasPrematchBets ? <div className="emptyCard">No public prematch bets for this match. Live Signals are settled separately.</div> : null}
      {hasPrematchBets && postgame.best_bet_result ? (
        <div className="emptyCard">
          <div className="statusCluster">{badges.map((badge) => <StatusPill key={badge} label={badge} tone="purple" />)}</div>
          <strong>{postgame.best_bet_result.market || "-"} · {postgame.best_bet_result.selection || "-"}</strong>
          <small>{postgame.best_bet_result.result || "-"} · {formatNum(postgame.best_bet_result.profit_1u, 2)}u</small>
        </div>
      ) : null}
      <div className="tableScroller comparisonScroller">
        <table className="comparisonTable">
          <thead>
            <tr>
              <th>Type</th>
              <th>Market</th>
              <th>Pick</th>
              <th>Prematch line</th>
              <th>Odds</th>
              <th>Projection</th>
              <th>Edge</th>
              <th>Actual value</th>
              <th>Result status</th>
              <th>Profit 1u</th>
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row) => (
              <tr key={row.key}>
                <td>Prematch Bets</td>
                <td>{row.market || "-"}</td>
                <td>{row.pick || "-"}</td>
                <td>{formatNum(row.line, 1)}</td>
                <td>{formatNum(row.odds, 2)}</td>
                <td>{formatNum(row.projection, 1)}</td>
                <td>{formatNum(row.edge, 1)}</td>
                <td>{formatNum(row.actualValue, 1)}</td>
                <td>{row.resultStatus || "-"}</td>
                <td>{formatNum(row.profit1u, 2)}</td>
              </tr>
            ))}
            {!displayRows.length ? <tr><td colSpan={10}>No prematch bet result rows yet.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function LiveMarketCards({ live }: { live: LiveResponse }) {
  const markets = useMemo(() => normalizeLiveMarkets(live), [live]);
  return (
    <div className="marketGrid liveMarkets">
      {markets.map((market) => (
        <div className="marketMini" key={market.key}>
          <span>{market.label}</span>
          <strong>{formatNum(market.line, 1)}</strong>
          <small>proj {formatNum(market.projection, 1)} · edge {formatNum(market.edge, 1)}</small>
          {market.prematchLine != null || market.lineMove != null ? <small>PM {formatNum(market.prematchLine, 1)} · move {signed(market.lineMove)}</small> : null}
          {market.histOverPct != null ? <small>Hist over {formatPercent(market.histOverPct)}{market.histOverPctHome != null && market.histOverPctAway != null ? ` · H${formatPercent(market.histOverPctHome)} / A${formatPercent(market.histOverPctAway)}` : ""}</small> : null}
          <small>O {formatNum(market.overOdds, 2)} / U {formatNum(market.underOdds, 2)} · {market.pick || "-"}</small>
          <StatusPill label={market.status} tone={market.status === "available" ? "green" : "neutral"} />
        </div>
      ))}
    </div>
  );
}

function LiveShotMarkets({ live, signals, sourceAgeSeconds }: { live: LiveResponse; signals: SignalResponse; sourceAgeSeconds: number | null }) {
  const rows = normalizeLiveShots(live);
  return (
    <section className="liveDataBlock">
      <div className="sectionHeading">
        <div><p className="eyebrow">LIVE SHOT REGRESSION</p><h3>2PM & 3PM</h3></div>
        <StatusPill label={`${rows.filter((row) => row.item.available !== false).length} MARKETS`} tone="green" />
      </div>
      <div className="tableScroller">
        <table className="comparisonTable compactTable liveShotTable">
          <thead><tr><th>Market</th><th>Line / Odds</th><th>Made</th><th>Hist</th><th>V2 / Edge</th><th>M4 / Edge</th><th>Pick</th></tr></thead>
          <tbody>
            {rows.map(({ key, kind, side, label, item }) => {
              const signalStatus = item.signal_status || signalForShot(signals, kind, side);
              return <tr key={key}>
                <td><strong>{label}</strong>{signalStatus ? <small className="signalMarker">SIGNAL</small> : null}</td>
                <td><strong>{formatNum(item.line, 1)}</strong><small>O {formatNum(item.odds_over, 2)} / U {formatNum(item.odds_under, 2)}</small></td>
                <td><strong>{formatNum(item.current, 0)}</strong><small>{item.attempts == null ? "attempts -" : `${formatNum(item.attempts, 0)} att · ${formatPercent(item.current_pct)}`}</small></td>
                <td>{formatPercent(item.hist_over_pct)}</td>
                <td><strong>{formatNum(asNumber(item.projection_v2 ?? item.projection_final ?? item.final_projection), 1)}</strong><small>{signed(item.edge_v2 ?? item.edge)}</small></td>
                <td><strong>{formatNum(item.projection_m4, 1)}</strong><small>{signed(item.edge_m4)}</small></td>
                <td><StatusPill label={item.pick || (item.available === false ? "MISSING" : "-")} tone={signalStatus ? "purple" : item.pick === "OVER" ? "green" : "neutral"} /><small>age {item.source_age_sec ?? item.source_age_seconds ?? sourceAgeSeconds ?? "-"}s</small></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function signalForShot(signals: SignalResponse, kind: "2PM" | "3PM", sideKey: "home" | "away" | "total"): boolean {
  const side = sideKey.toUpperCase();
  return signals.items.some((signal) => {
    const market = `${signal.market || ""} ${signal.selection || ""}`.toUpperCase();
    return market.includes(kind) && (sideKey === "total" ? market.includes("TOTAL") : market.includes(side));
  });
}

function LivePacePanel({ live }: { live: LiveResponse }) {
  const pace = live.live_pace;
  if (!pace) return null;
  return <section className="liveDataBlock">
    <div className="sectionHeading"><div><p className="eyebrow">POSSESSION TELEMETRY</p><h3>PBP Pace</h3></div><StatusPill label={`${pace.tempo || "UNKNOWN"}${pace.confidence ? ` · ${pace.confidence}` : ""}`} tone="neutral" /></div>
    <div className="miniMetrics livePaceMetrics">
      <Metric label="PBP pace" value={formatNum(pace.pbp_pace, 1)} />
      <Metric label="M4 pace" value={formatNum(pace.m4_pace, 1)} />
      <Metric label="Delta" value={signed(pace.delta)} />
      <Metric label="Avg possession" value={`${formatNum(pace.avg_possession_seconds, 1)}s`} />
      <Metric label="Home possession" value={`${formatNum(pace.home_avg_possession_seconds, 1)}s`} />
      <Metric label="Away possession" value={`${formatNum(pace.away_avg_possession_seconds, 1)}s`} />
    </div>
  </section>;
}

function LiveTeamStatistics({ live }: { live: LiveResponse }) {
  const home = live.team_statistics?.home || {};
  const away = live.team_statistics?.away || {};
  if (!Object.keys(home).length && !Object.keys(away).length) return null;
  const rows = [home, away];
  return <section className="liveDataBlock">
    <div className="sectionHeading"><div><p className="eyebrow">OFFICIAL LIVE BOX</p><h3>Team Statistics</h3></div><StatusPill label="LIVE" tone="red" /></div>
    <div className="tableScroller"><table className="comparisonTable compactTable liveTeamStats"><thead><tr><th>Team</th><th>PTS</th><th>2PT</th><th>3PT</th><th>FT</th><th>REB</th><th>OREB</th><th>DREB</th><th>AST</th><th>TOV</th><th>PF</th></tr></thead><tbody>
      {rows.map((row, index) => <tr key={String(row.tricode || index)}><td><strong>{String(row.name || row.tricode || (index ? "Away" : "Home"))}</strong></td><td>{stat(row.pts)}</td><td>{ratioStat(row.fg2)}</td><td>{ratioStat(row.fg3)}</td><td>{ratioStat(row.ft)}</td><td>{stat(row.reb)}</td><td>{stat(row.oreb)}</td><td>{stat(row.dreb)}</td><td>{stat(row.ast)}</td><td>{stat(row.tov)}</td><td>{stat(row.fouls)}</td></tr>)}
    </tbody></table></div>
  </section>;
}

function stat(value: unknown): string { return value == null ? "-" : String(value); }
function ratioStat(value: unknown): string {
  const raw = stat(value);
  if (!raw.includes("/")) return raw;
  const [made, attempts] = raw.split("/").map(Number);
  return Number.isFinite(made) && Number.isFinite(attempts) && attempts > 0 ? `${raw} (${Math.round(made / attempts * 100)}%)` : raw;
}
function signed(value?: number | null): string { return value == null ? "-" : `${value >= 0 ? "+" : ""}${value.toFixed(1)}`; }
function formatPercent(value?: number | null): string { return value == null ? "-" : `${value.toFixed(0)}%`; }

export function SignalSummaryRail({ settledSummary }: { settledSummary?: SignalResponse["summary"] | null }) {
  const { signals, signalsError } = useLiveMatchState();
  const currentSummary = signals.summary || { wins: 0, losses: 0, pushes: 0, profit_1u: 0 };
  return (
    <>
      <div className="railCard">
        <h3>Live Signals</h3>
        {signalsError ? (
          <div className="railRow"><span>Status</span><strong>Signals unavailable</strong></div>
        ) : (
          <>
            <div className="railRow"><span>Count</span><strong>{signals.count || 0}</strong></div>
            <div className="railRow"><span>W/L/P</span><strong>{currentSummary.wins || 0}/{currentSummary.losses || 0}/{currentSummary.pushes || 0}</strong></div>
            <div className="railRow"><span>Live Signals P/L</span><strong>{formatNum(currentSummary.profit_1u, 2)}u</strong></div>
          </>
        )}
      </div>
      <div className="railCard">
        <h3>Settled Live Signals</h3>
        <div className="railRow"><span>Wins</span><strong>{settledSummary?.wins ?? 0}</strong></div>
        <div className="railRow"><span>Losses</span><strong>{settledSummary?.losses ?? 0}</strong></div>
        <div className="railRow"><span>Live Signals P/L</span><strong>{formatNum(settledSummary?.profit_1u, 2)}u</strong></div>
      </div>
    </>
  );
}

function SignalsPanel() {
  const { signals, signalsError, retrySignals } = useLiveMatchState();
  const error = Boolean(signalsError);
  return (
    <section className="panel" id="signals">
      <div className="panelHeader">
        <h2>Live Signals</h2>
        <StatusPill label={`${signals.count || 0} LIVE SIGNALS`} tone="green" />
      </div>
      {error ? (
        <div className="stateBox danger">
          <span>Signals temporarily unavailable</span>
          <button type="button" className="textButton" onClick={retrySignals}>Retry</button>
        </div>
      ) : null}
      {!error && !signals.items.length ? <div className="emptyCard">No live signals for this match</div> : null}
      <div className="signalGrid">
        {signals.items.map((signal) => (
          <div className="signalCard" key={signalKey(signal)}>
            <span>{signal.market}</span>
            <strong>{signal.selection}</strong>
            <small>line {formatNum(signal.line, 1)} · odds {formatNum(signal.odds, 2)} · edge {formatNum(signal.edge, 1)}</small>
            <small>{signal.status || "WATCH"} · {signal.result_status || "open"} · {formatNum(signal.profit_1u, 2)}u</small>
            <small>{signal.created_at || "-"}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="metricCard"><span>{label}</span><strong>{value}</strong></div>;
}
