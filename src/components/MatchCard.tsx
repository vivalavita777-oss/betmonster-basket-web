import Link from "next/link";
import { MatchItem, MatchMarketSummary, PrematchBetPreview } from "@/lib/api";
import { formatMatchDate, formatMatchTime } from "@/lib/time";

export function sourceLabel(match: MatchItem): string {
  const source = match.calculation_source?.toUpperCase() || "NO";
  const roster = match.roster_state?.toUpperCase();
  return roster ? `${source} / ${roster}` : source;
}

export function normalizeMatchStatus(match: MatchItem): string {
  return match.has_live ? "LIVE" : (match.public_status || match.status || "scheduled").toUpperCase();
}

const value = (input?: number | null, digits = 1) => input == null ? "-" : input.toFixed(digits);
const odds = (input?: number | null) => input == null ? "-" : input.toFixed(2);
const signed = (input?: number | null) => input == null ? "-" : `${input >= 0 ? "+" : ""}${input.toFixed(1)}`;

function MarketStrip({ market }: { market?: MatchMarketSummary }) {
  const cells = [
    ["HCP", market?.spread?.home_line == null ? "-" : `${signed(market.spread.home_line)} · ${odds(market.spread.home_odds)}`, `M4 ${signed(market?.spread?.m4_margin)}`],
    ["TOTAL", market?.total?.line == null ? "-" : `${value(market.total.line)} · O${odds(market.total.over_odds)}/U${odds(market.total.under_odds)}`, `M2 ${value(market?.total?.m2)} / M4 ${value(market?.total?.m4)}`],
    ["IT HOME", value(market?.it_home?.line), `Consensus ${value(market?.it_home?.consensus)}`],
    ["IT AWAY", value(market?.it_away?.line), `Consensus ${value(market?.it_away?.consensus)}`],
    [market?.extra?.market || "EXTRA", market?.extra?.line == null ? "-" : `O${value(market.extra.line)}`, `Projection ${value(market?.extra?.projection)}`],
  ];
  return <div className="cardMarketStrip">{cells.map(([label,line,model])=><div className="cardMarketCell" key={label}><span>{label}</span><strong>{line}</strong><small>{model}</small></div>)}</div>;
}

function signalText(signal: PrematchBetPreview): string {
  const status=signal.decision_status?.replace("PLAY_HIGH","PLAY HIGH").replace("WATCH_PENDING_CONF","WATCH CONF").replace("BLOCKED_", "BLOCKED · ") || "SIGNAL";
  return `${status} · ${signal.market || "Market"} ${signal.final_selection || ""}${signal.line == null ? "" : ` ${signal.line}`}`;
}

function clock(timestamp?: string | null): string { return timestamp ? new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"UTC"}).format(new Date(timestamp)) : "-"; }
function stale(timestamp?:string|null,threshold?:number):boolean { return Boolean(timestamp&&threshold&&Date.now()-new Date(timestamp).getTime()>threshold*1000); }

export function MatchCard({ match }: { match: MatchItem }) {
  const status=normalizeMatchStatus(match);const summary=match.prematch_bets_summary;const previews=(summary?.items_preview||[]).slice(0,2);const updates=match.source_updates;
  return <Link href={`/match/${match.game_id}`} className="matchCard">
    <div className="cardTop"><span className="league">{match.league||"Basketball"}</span><span className={`matchCardStatus ${status.toLowerCase()}`}>{status}</span><span className="cardStage">{sourceLabel(match)}</span><time>{formatMatchTime(match.game_date)}</time></div>
    <div className="cardTeams">
      <strong>{match.home_team||"Home"}</strong><b>{odds(match.market_summary?.moneyline?.home_odds)}</b>
      <strong>{match.away_team||"Away"}</strong><b>{odds(match.market_summary?.moneyline?.away_odds)}</b>
    </div>
    <MarketStrip market={match.market_summary}/>
    <div className="cardSignals">{previews.length?previews.map((signal,index)=><span className={`betChip ${String(signal.decision_status).toLowerCase()}`} key={`${signal.rule_code}-${index}`}>{signalText(signal)}</span>):<span className="muted">No prematch bet</span>}{(summary?.remaining_count||0)>0?<span className="moreSignals">+{summary?.remaining_count} more</span>:null}</div>
    <div className="freshness"><span title={updates?.calculated_at_utc||"Unavailable"}>Calc {clock(updates?.calculated_at_utc)}</span><span className={stale(updates?.line_updated_at_utc,updates?.line_stale_after_seconds)?"stale":""} title={updates?.line_updated_at_utc||"Unavailable"}>Line {clock(updates?.line_updated_at_utc)}{stale(updates?.line_updated_at_utc,updates?.line_stale_after_seconds)?" · STALE LINE":""}</span><span className={stale(updates?.roster_updated_at_utc,updates?.roster_stale_after_seconds)?"stale":""} title={updates?.roster_updated_at_utc||"Unavailable"}>Roster {clock(updates?.roster_updated_at_utc)}{stale(updates?.roster_updated_at_utc,updates?.roster_stale_after_seconds)?" · STALE ROSTER":""}</span></div>
    <span className="cardDate">{formatMatchDate(match.game_date)}</span>
  </Link>;
}
