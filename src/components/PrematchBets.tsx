"use client";

import { FormEvent, ReactNode, useMemo, useState } from "react";
import useSWR from "swr";
import { apiGet, PrematchBetItem, PrematchBetsResponse } from "@/lib/api";

type Filters={date_from:string;date_to:string;market:string;rule_code:string;stage:string;decision_status:string;result_status:string;cohort:string;is_primary:string;search:string};
const empty:Filters={date_from:"",date_to:"",market:"",rule_code:"",stage:"",decision_status:"",result_status:"",cohort:"",is_primary:"",search:""};
const fetcher=(path:string)=>apiGet<PrematchBetsResponse>(path);
const number=(value?:number|null,digits=1)=>value==null?"-":value.toFixed(digits);
const percent=(value?:number|null)=>value==null?"-":`${(value*100).toFixed(1)}%`;

export function PrematchBets(){
  const [draft,setDraft]=useState<Filters>(empty);const [filters,setFilters]=useState<Filters>(empty);const [view,setView]=useState<"current"|"history">("current");const [page,setPage]=useState(1);const [selected,setSelected]=useState<PrematchBetItem|null>(null);
  const path=useMemo(()=>{const q=new URLSearchParams({league:"WNBA",view,page:String(page),page_size:"50"});Object.entries(filters).forEach(([key,value])=>{if(value)q.set(key,value)});return `/api/v1/public/basket/prematch-bets?${q}`},[filters,page,view]);
  const {data,error,isLoading}=useSWR(path,fetcher,{keepPreviousData:true});
  const grouped=useMemo(()=>{const groups=new Map<string,PrematchBetItem[]>();for(const item of data?.items||[]){const key=item.tipoff_at_utc.slice(0,10);groups.set(key,[...(groups.get(key)||[]),item])}return [...groups]},[data]);
  const submit=(event:FormEvent)=>{event.preventDefault();setFilters(draft);setPage(1)};
  const reset=()=>{setDraft(empty);setFilters(empty);setPage(1)};
  const summary=data?.summary;
  return <section className="pageStack prematchBetsPage">
    <div className="sectionHeader"><div><h1>Prematch Bets</h1><p>{view==="current"?"One current decision per game and rule":"Immutable EXP/CONF revision history"}</p></div><span className="countBadge">{data?.pagination.total||0} decisions</span></div>
    <div className="betsViewSwitch" role="group" aria-label="Ledger view"><button className={view==="current"?"active":""} onClick={()=>{setView("current");setPage(1)}}>Current decisions</button><button className={view==="history"?"active":""} onClick={()=>{setView("history");setPage(1)}}>Revision history</button></div>
    <div className="betsKpis">
      <Kpi label="Win / Loss" value={`${summary?.wins||0} / ${summary?.losses||0}`}/><Kpi label="Win Rate" value={percent(summary?.win_rate)}/><Kpi label="ROI" value={percent(summary?.roi)}/><Kpi label="Profit, u" value={number(summary?.profit_units,2)}/><Kpi label="Bets / Rows" value={`${summary?.bets_total||0} / ${summary?.signals_total||0}`}/><Kpi label="Pending bets" value={String(summary?.pending||0)}/>
    </div>
    <p className="metricsScope">KPI: unique PRIMARY PLAY/PLAY_HIGH bets in the current filters; EXP-only 2PM bets are included</p>
    <form className="betsFilters" onSubmit={submit}>
      <Filter label="League"><select disabled value="WNBA"><option>WNBA</option></select></Filter>
      <Filter label="Date from"><input type="date" value={draft.date_from} onChange={e=>setDraft({...draft,date_from:e.target.value})}/></Filter>
      <Filter label="Date to"><input type="date" value={draft.date_to} onChange={e=>setDraft({...draft,date_to:e.target.value})}/></Filter>
      <Select label="Market" field="market" value={draft.market} values={["MAIN_HCP","MAIN_TOTAL","MAIN_IT_HOME","2PM_HOME","2PM_TOTAL"]} set={v=>setDraft({...draft,market:v})}/>
      <Select label="Rule" field="rule_code" value={draft.rule_code} values={["WNBA_M4_CONF_DOG_HCP","WNBA_M4_CONF_TOTAL_BIAS_OVER","WNBA_M2_CONF_IT1_OVER","WNBA_2PM_HOME_LINE_OVER","WNBA_2PM_TOTAL_LINE_OVER"]} set={v=>setDraft({...draft,rule_code:v})}/>
      <Select label="Stage" field="stage" value={draft.stage} values={["EXP","CONF"]} set={v=>setDraft({...draft,stage:v})}/>
      <Select label="Decision" field="decision_status" value={draft.decision_status} values={["PLAY_HIGH","PLAY","WATCH_PENDING_CONF","BLOCKED_MODEL_OUTLIER","BLOCKED_DATA_QUALITY","BLOCKED_AFTER_TIPOFF","BLOCKED_SOURCE_CONFLICT","NOT_MATCHED_AFTER_CONF","NOT_MATCHED_AFTER_REVISION"]} set={v=>setDraft({...draft,decision_status:v})}/>
      <Select label="Result" field="result_status" value={draft.result_status} values={["WIN","LOSS","PUSH","VOID","PENDING_RESULT","MISSING_MARKET_FACT"]} set={v=>setDraft({...draft,result_status:v})}/>
      <Select label="Cohort" field="cohort" value={draft.cohort} values={["FORWARD_CAPTURED","BACKFILLED_VERIFIED","BACKFILLED_RESEARCH"]} set={v=>setDraft({...draft,cohort:v})}/>
      <Select label="Correlation" field="is_primary" value={draft.is_primary} values={["true","false"]} labels={["Primary only","Correlated only"]} set={v=>setDraft({...draft,is_primary:v})}/>
      <Filter label="Search"><input placeholder="Team, game, rule, selection" value={draft.search} onChange={e=>setDraft({...draft,search:e.target.value})}/></Filter>
      <div className="filterActions"><button type="submit">Apply filters</button><button type="button" className="secondaryButton" onClick={reset}>Reset filters</button></div>
    </form>
    {isLoading?<div className="stateBox">Loading frozen signals...</div>:null}{error?<div className="stateBox danger">Prematch Bets API unavailable.</div>:null}
    {!isLoading&&!error&&!grouped.length?<div className="stateBox">No signals match these filters.</div>:null}
    {grouped.map(([date,items])=><section className="betsDateGroup" key={date}><h2>{date}</h2><div className="tableScroller"><table className="betsTable"><thead><tr><th>Date/time</th><th>League / Match</th><th>Rule / Market</th><th>Selection</th><th>Line / Odds</th><th>Projection / Edge</th><th>Stage / Decision</th><th>Correlation</th><th>Result / Fact</th><th>Stake / Profit</th><th>Cohort</th></tr></thead><tbody>{items.map(item=><BetRow item={item} key={item.signal_id} open={()=>setSelected(item)}/>)}</tbody></table></div></section>)}
    <div className="pagination"><button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {data?.pagination.page||page} of {Math.max(1,data?.pagination.pages||1)}</span><button disabled={!data||page>=data.pagination.pages} onClick={()=>setPage(page+1)}>Next</button></div>
    {selected?<EvidenceDrawer item={selected} close={()=>setSelected(null)}/>:null}
  </section>;
}

function Kpi({label,value}:{label:string;value:string}){return <div className="betKpi"><span>{label}</span><strong>{value}</strong></div>}
function Filter({label,children}:{label:string;children:ReactNode}){return <label className="filterField"><span>{label}</span>{children}</label>}
function Select({label,field,value,values,labels,set}:{label:string;field:string;value:string;values:string[];labels?:string[];set:(v:string)=>void}){return <Filter label={label}><select aria-label={field} value={value} onChange={e=>set(e.target.value)}><option value="">All</option>{values.map((item,index)=><option value={item} key={item}>{labels?.[index]||item}</option>)}</select></Filter>}

function BetRow({item,open}:{item:PrematchBetItem;open:()=>void}){
  const date=new Date(item.tipoff_at_utc);const play=["PLAY","PLAY_HIGH"].includes(item.decision_status);const result=item.result_status||(play?"PENDING":"NO BET");
  const stages=(item.stage_history||[]).map(row=>`${row.stage} ${row.decision_status}`).join(" > ");const stake=item.official_stake_units??(item.is_primary&&play?item.stake_units:0);
  const factValue=item.actual_market_value??item.fact_market_value;const factNote=!play&&item.fact_result_status?` · would ${item.fact_result_status}`:"";
  const correlationNote=item.is_primary?(play?"official bet":"primary evaluation, no bet"):"alternative, not staked";
  return <tr className="betRow" onClick={open} tabIndex={0} onKeyDown={event=>{if(event.key==="Enter")open()}}><td><strong>{date.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"UTC"})} UTC</strong><small>{item.snapshot_created_at_utc}</small></td><td>{item.league}<strong>{item.home_team} vs {item.away_team}</strong><small>{item.game_id}</small></td><td>{item.rule_code}<strong>{item.market}</strong><small>{item.ruleset_version}</small></td><td>{item.final_selection||item.selection||"-"}<small>Raw: {item.raw_selection||"-"}</small></td><td>{number(item.line)}<small>{number(item.odds,2)}</small></td><td>{number(item.projection)}<small>Edge {number(item.edge)}</small></td><td><span className={`stageBadge ${item.stage.toLowerCase()}`}>{item.stage}</span><span className={`decisionBadge ${item.decision_status.toLowerCase()}`}>{item.decision_status}</span><small>{stages||item.stage}</small><small>{(item.confirmation_status||"UNAVAILABLE").replaceAll("_"," ")}</small></td><td><strong>{item.is_primary?"PRIMARY":"CORRELATED"}</strong><small>{correlationNote}</small></td><td><span className={`resultBadge ${result.toLowerCase().replaceAll(" ","_")}`}>{result}</span><small>{item.home_score==null?"-":`${item.home_score}:${item.away_score}`} / {number(factValue)}{factNote}</small></td><td>{number(stake)}u<small>{number(item.profit_units,2)}u</small></td><td>{item.cohort}<small>{item.calculation_revision.slice(0,12)}</small></td></tr>
}

function EvidenceDrawer({item,close}:{item:PrematchBetItem;close:()=>void}){return <div className="drawerBackdrop" onClick={close}><aside className="evidenceDrawer" onClick={e=>e.stopPropagation()} aria-label="Signal evidence"><div className="drawerHeader"><div><span>{item.ruleset_version}</span><h2>{item.rule_code}</h2></div><button onClick={close} aria-label="Close evidence">Close</button></div><dl><dt>Decision</dt><dd>{item.decision_status}</dd><dt>Stage progression</dt><dd>{(item.stage_history||[]).map(row=>`${row.stage}: ${row.decision_status}`).join(" > ")||item.stage}</dd><dt>CONF status</dt><dd>{item.confirmation_status||"UNAVAILABLE"}</dd><dt>Correlation</dt><dd>{item.correlation_status}</dd><dt>Raw / final</dt><dd>{item.raw_selection||"-"} / {item.final_selection||"-"}</dd><dt>Calculation revision</dt><dd>{item.calculation_revision}</dd><dt>Snapshot</dt><dd>{item.snapshot_created_at_utc}</dd><dt>Line update</dt><dd>{item.line_updated_at_utc||"UNAVAILABLE"}</dd><dt>Roster update</dt><dd>{item.roster_updated_at_utc||"UNAVAILABLE"}</dd></dl><h3>Rule evidence</h3><pre>{JSON.stringify(item.evidence_json||{},null,2)}</pre><h3>Settlement evidence</h3><pre>{JSON.stringify(item.settlement_evidence_json||{},null,2)}</pre></aside></div>}
