"use client";
import {useEffect,useState,type ReactNode} from 'react';
import Link from 'next/link';
import {asNumber} from '@/lib/matchUtils';
import {formatNum} from '@/lib/api';
import {StatusPill} from '@/components/StatusPill';
import type {CenterBlock,ReadState,PrematchData,CenterProfile,TeamFormData,MarketsData,MarketQuote,ModelsData,Projection,PlayersData,ResultData,SignalData} from '@/lib/per100/types';
import {useLocale} from './Per100Shell';

// Share in-flight reads across Strict Mode mounts, using the complete URL key.
// Bound backend work instead of aborting and immediately duplicating SQL requests.
// This is not a response cache or retry: failures reach every active subscriber.
const inFlight=new Map<string,Promise<unknown>>();
const pending:Array<()=>void>=[];let activeReads=0;
function drain(){while(activeReads<2&&pending.length)pending.shift()!()}
function readJson(url:string):Promise<unknown>{
 const existing=inFlight.get(url);if(existing)return existing;
 const promise=new Promise<unknown>((resolve,reject)=>{
  pending.push(()=>{activeReads++;fetch('/api/backend'+url,{cache:'no-store'})
   .then(async r=>{if(!r.ok)throw Error(String(r.status));return r.json()})
   .then(resolve,reject).finally(()=>{activeReads--;inFlight.delete(url);drain()});
  });
 });
 inFlight.set(url,promise);drain();return promise;
}

// A cancelled navigation cannot publish stale data into a different game or filter.
export function useRead<T>(url:string|null):ReadState<T>{
 const [data,setData]=useState<T|null>(null);const [error,setError]=useState('');
 useEffect(()=>{let active=true;setData(null);setError('');if(!url)return()=>{active=false};
  readJson(url).then(v=>{if(active)setData(v as T)}).catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[url]);return {data,error};
}

const value=(v:unknown,digits=1)=>formatNum(asNumber(v),digits);
const date=(v:string|null|undefined)=>v?new Date(v).toLocaleString(): '—';
const pct=(v:unknown)=>asNumber(v)==null?'—':`${value(Number(v)*100)}%`;
export function SourceReason({reason}:{reason:string|null|undefined}){
 const {t}=useLocale();const descriptions:Record<string,[string,string]>={
  NO_FONBET_PAYLOAD_FOR_CANONICAL_GAME:['В per100_data нет линии Fonbet для этого матча.','No Fonbet payload for this canonical game in per100_data.'],
  NO_SAVED_BOOKMAKER_MARKETS:['Для этого матча котировки не сохранены.','No bookmaker markets have been saved for this game.'],
  NOT_CALCULATED_IN_PER100_DATA:['Результаты ALL1 / моделей не переданы в per100_data.','ALL1 / model results have not been published into per100_data.'],
  NO_COMPLETED_GAMES_BEFORE_KICKOFF:['В этой лиге и сезоне нет завершённых игр команды до kickoff.','No completed team games before kickoff in this league and season.'],
  NO_COMPLETED_TEAM_HISTORY_IN_THIS_LEAGUE_SEASON:['В текущей лиге и сезоне нет предшествующей истории этих команд.','No prior team history in this league and season.'],
  NO_PUBLISHED_RECOMMENDATIONS:['В разрешённом источнике нет опубликованных рекомендаций.','No published recommendations in the allowed source.'],
  NO_SIGNALS_IN_PER100_DATA:['В per100_data нет сигналов для этого матча.','No signals for this game in per100_data.'],
  GAME_NOT_FINISHED:['Итоговая статистика ещё не опубликована.','Final statistics are not published yet.'],
 };
 const words=reason?descriptions[reason]:null;return <><p>{words?t(...words):reason||'—'}</p>{reason&&<small className="small">{reason}</small>}</>;
}

function Load<T>({read,children}:{read:ReadState<CenterBlock<T>>;children:(block:CenterBlock<T>)=>ReactNode}){
 const {t}=useLocale();return read.error?<div className="empty" role="alert">{t('Раздел не удалось загрузить','This section could not be loaded')}: HTTP {read.error}</div>:!read.data?<p role="status">{t('Загрузка…','Loading…')}</p>:<>{children(read.data)}</>;
}

export function ProfileControls({window,side,onWindow,onSide}:{window:string;side:string;onWindow:(v:string)=>void;onSide:(v:string)=>void}){
 const {t}=useLocale();return <div className="filters"><div className="pillbar" aria-label="Profile window">{[['season','Season'],['last5','L5'],['last10','L10']].map(([w,label])=><button key={w} className={window===w?'active':''} aria-pressed={window===w} onClick={()=>onWindow(w)}>{label}</button>)}</div><select aria-label="Profile venue" value={side} onChange={e=>onSide(e.target.value)}>{[['all',t('Все площадки','All venues')],['home','Home'],['away','Away']].map(([s,label])=><option key={s} value={s}>{label}</option>)}</select></div>;
}

export function PregameProfiles({base,gameId,window,side,onWindow,onSide,onState}:{base:string;gameId:string;window:string;side:string;onWindow:(s:string)=>void;onSide:(s:string)=>void;onState?:(s:string)=>void}){
 const {t}=useLocale();const read=useRead<CenterBlock<PrematchData>>(`${base}/prematch?window=${window}&side=${side}`);
 useEffect(()=>{onState?.(read.error?'HTTP '+read.error:read.data?.status||'LOADING')},[read.error,read.data,onState]);
 return <section className="section" data-testid="pregame-profiles"><div className="section-head"><div><span className="eyebrow">AS-OF · {t('Целевой матч исключён','Target game excluded')}</span><h2>{t('Команды до матча','Teams before tipoff')} #{gameId}</h2></div><ProfileControls {...{window,side,onWindow,onSide}}/></div><Load read={read}>{block=><div className="grid2">{Object.entries(block.data.teams).map(([s,p])=><ProfileCard key={s} profile={p}/>)}</div>}</Load></section>;
}

function ProfileCard({profile:p}:{profile:CenterProfile}){
 const {t}=useLocale();const o=p.overview;
 return <div className="panel" data-testid="team-profile-card"><div className="panel-head"><h3>{p.team_name}</h3><span className="tag">GP {value(o.gp,0)}</span></div>{!p.available?<SourceReason reason={p.reason}/>:<><div className="stats-grid per100-metrics">{[['ortg','ORtg'],['drtg','DRtg'],['net_rtg','NetRtg'],['pace40_shared','Pace40 shared']].map(([key,label])=><div className="kpi" key={key} title={JSON.stringify(p.paired_rates[key])}><div className="key">{label}</div><div className="value">{value(o[key])}</div><div className="small">{p.paired_rates[key]?.quality||'—'} · N={p.paired_rates[key]?.games_used??o.games_used} · {t('суммы числителей / знаменателей','pooled numerators / denominators')}</div></div>)}</div><div className="stats-grid per100-metrics" style={{marginTop:12}}>{[['pts','PPG'],['opp_pts','Opp PPG'],['two_p_pct','2PT%'],['three_p_pct','3PT%']].map(([key,label])=><div className="kpi" key={key}><div className="key">{label}</div><div className="value">{key.endsWith('_pct')?pct(o[key]):value(o[key])}</div></div>)}</div>{['efg_pct','ts_pct','orb_pct','ftr','ast_tov','tov_per100'].some(k=>o[k]!=null)&&<p className="small">{[['efg_pct','eFG%'],['ts_pct','TS%'],['orb_pct','ORB%'],['ftr','FTr'],['ast_tov','AST/TOV'],['tov_per100','TOV/100']].filter(([key])=>o[key]!=null).map(([key,label])=>`${label} ${key.endsWith('_pct')?pct(o[key]):value(o[key])}`).join(' · ')}</p>}<p className="small">{p.source==='PROFILE_V2_SNAPSHOT'?'Profile V2':t('AS-OF из сохранённых канонических статистик','AS-OF from saved canonical statistics')} · {String(o.basis||'—')}</p><details><summary className="small">{t('Источник, выборка и актуальность','Source, sample and freshness')}</summary><p className="small">AS-OF: {date(p.history_cutoff_at)} · {p.input_game_ids.join(', ')}</p><p className="small">{p.snapshot_reason||'COMPLETE_TO_KICKOFF'} · {p.source_fingerprint.slice(0,16)}</p>{p.source_snapshot&&<pre className="per100-uid small" style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{JSON.stringify(p.source_snapshot,null,2)}</pre>}</details></>}</div>;
}

export function MarketHero({read}:{read:ReadState<CenterBlock<MarketsData>>}){
 const {t}=useLocale();const rows=read.data?.data.rows.filter(r=>r.source==='Fonbet'&&r.period==='FT'&&['moneyline','handicap','total','team_total_home','team_total_away'].includes(r.market))||[];
 if(!rows.length)return null;
 return <section className="panel section" data-testid="market-hero"><div className="panel-head"><strong>Fonbet · {t('Последняя сохранённая линия','Last saved line')}</strong><span className="tag">{rows[0].freshness} · {date(rows[0].quote_at)}</span></div><div className="pillbar">{rows.map((r,index)=><span className="tag" key={index}>{r.market} {r.side} {r.line??''} · {value(r.odds,2)}</span>)}</div></section>;
}

function modelValue(model:Projection|null|undefined,row:MarketQuote){
 if(!model||row.period!=='FT')return null;
 if(row.market==='total')return model.total;
 if(row.market==='team_total_home')return model.home;
 if(row.market==='team_total_away')return model.away;
 if(row.market==='handicap'&&model.home!=null&&model.away!=null)return row.side==='AWAY'?model.away-model.home:model.home-model.away;
 return null;
}

// Same WNBA Match Center structure: model board, main/period markets, provenance.
export function LineMarketsSection({markets,models}:{markets:ReadState<CenterBlock<MarketsData>>;models:ReadState<CenterBlock<ModelsData>>}){
 const {t}=useLocale();const [source,setSource]=useState('Fonbet');const [period,setPeriod]=useState('FT');const [page,setPage]=useState(0);const [variant,setVariant]=useState(0);
 const rows=markets.data?.data.rows||[];const sources=[...new Set(rows.map(r=>r.source))];const selected=sources.includes(source)?source:sources[0];
 const periods=[...new Set(rows.filter(r=>r.source===selected).map(r=>r.period))];const chosenPeriod=periods.includes(period)?period:periods[0];
 const filtered=rows.filter(r=>r.source===selected&&r.period===chosenPeriod);const current=models.data?.data.variants[variant];
 useEffect(()=>setPage(0),[selected,chosenPeriod]);
 return <section className="panel section" data-testid="line-markets"><div className="panel-head"><h2>Line Markets</h2><StatusPill label={markets.data?.status||'LOADING'}/></div>
 <Load read={models}>{block=>block.available?<><div className="pillbar">{block.data.variants.map((v,index)=><button key={v.source} onClick={()=>setVariant(index)} className={index===variant?'active':''}>{v.stage}</button>)}</div><div className="stats-grid per100-metrics">{Object.entries(current?.models||{}).filter(([,p])=>p).map(([name,p])=><div className="kpi" key={name}><div className="key">{name.toUpperCase()}</div><div className="value">{value(p?.total)}</div><span className="small">{value(p?.home)} : {value(p?.away)}</span></div>)}</div><p className="small">{current?.source} · {current?.version||'VERSION_UNKNOWN'} · {date(current?.generated_at)} · roster: {current?.roster_basis||'UNKNOWN'}</p></>:<div className="empty"><SourceReason reason={block.reason}/></div>}</Load>
 <Load read={markets}>{block=>!block.available?<div className="empty"><SourceReason reason={block.reason}/></div>:<><div className="filters"><select aria-label="Market source" value={selected} onChange={e=>setSource(e.target.value)}>{sources.map(s=><option key={s}>{s}</option>)}</select><select aria-label="Market period" value={chosenPeriod} onChange={e=>setPeriod(e.target.value)}>{periods.map(p=><option key={p}>{p}</option>)}</select><span className="small">{filtered.length} {t('котировок','quotes')}</span></div>{block.data.fonbet.status!=='CONNECTED'&&<div className="small"><SourceReason reason={block.data.fonbet.reason}/></div>}<div className="table-scroll"><table className="per100-match-table"><thead><tr>{['Market','Period / Side','Line','Odds','M2','M4','Consensus','Edge','Status','Source / freshness'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{filtered.slice(page*50,page*50+50).map((r,index)=><tr key={`${page}:${index}`}><td>{r.market}</td><td>{r.period} · {r.side}</td><td>{value(r.line)}</td><td>{value(r.odds,2)}</td><td>{value(modelValue(current?.models.m2,r))}</td><td>{value(modelValue(current?.models.m4,r))}</td><td>{value(modelValue(current?.models.consensus,r))}</td><td title={r.edge_reason}>{value(r.edge)}</td><td>{r.status||'LINE_ONLY'}</td><td style={{whiteSpace:'normal',minWidth:150,maxWidth:220}}>{r.source} · {r.bookmaker}{r.quality_reason&&<><br/><span className="small">{r.status} · {t('Сторона и знак форы не сохранены; O/U — исходные обозначения провайдера.','Team side and handicap sign are not stored; O/U are raw provider labels.')}</span></>}<br/><span className="small">{r.freshness} · {r.snapshot_kind}<br/>{r.quote_at?date(r.quote_at):t('Время котировки неизвестно; архив получен ','Quote time unknown; archive fetched ')+date(r.fetched_at)}</span></td></tr>)}</tbody></table></div><div className="filters"><button className="btn" disabled={!page} onClick={()=>setPage(p=>p-1)}>←</button><span>{page+1} / {Math.max(1,Math.ceil(filtered.length/50))}</span><button className="btn" disabled={(page+1)*50>=filtered.length} onClick={()=>setPage(p=>p+1)}>→</button></div></>}</Load>
 </section>;
}

export function TeamFormSection({base,league,season}:{base:string;league:string;season:string}){
 const {t}=useLocale();const read=useRead<CenterBlock<TeamFormData>>(`${base}/team-form`);const [window,setWindow]=useState('last5');const [side,setSide]=useState('all');
 return <section className="section" data-testid="team-form"><div className="section-head"><h2>Team Form</h2><div className="filters"><select aria-label="Form window" value={window} onChange={e=>setWindow(e.target.value)}>{[['last3','L3'],['last5','L5'],['last10','L10'],['season','Season']].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select><select aria-label="Form venue" value={side} onChange={e=>setSide(e.target.value)}>{['all','home','away'].map(v=><option key={v}>{v}</option>)}</select></div></div><Load read={read}>{block=>!block.available?<div className="panel"><SourceReason reason={block.reason}/></div>:Object.entries(block.data.teams).map(([s,team])=>{
  const profile=team.splits[side]?.[window]?.overview||{};const all=team.history||team.recent_games;const venue=all.filter(g=>side==='all'||g.side===side);const limit=window==='season'?venue.length:Number(window.replace('last',''));const games=venue.slice(0,limit);
  return <div className="panel section" key={s}><div className="panel-head"><h3>{team.team_name}</h3><span className="tag">GP {value(profile.gp,0)} · {t('Победы','Wins')} {value(profile.wins,0)}</span></div><p>PPG {value(profile.pts)} · Opp {value(profile.opp_pts)} · ORtg {value(profile.ortg)} · DRtg {value(profile.drtg)} · Net {value(profile.net_rtg)} · Pace40 {value(profile.pace40_shared)}</p><div className="table-scroll"><table className="per100-match-table"><thead><tr>{['Date','H/A','Opponent','Score','W/L','ORtg','DRtg','Net','Pace40','2P','3P','REB / AST / TOV','Q1–Q4','Quality'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{games.map(g=><tr key={g.game_id}><td><Link href={`/games/${league}/${season}/${g.game_id}`}>{date(g.game_date)} · #{g.game_id}</Link></td><td>{g.side}</td><td>{g.opponent}</td><td>{value(g.points,0)}:{value(g.opp_points,0)}</td><td>{g.result}</td><td>{value(g.ortg)}</td><td>{value(g.drtg)}</td><td>{g.ortg!=null&&g.drtg!=null?value(g.ortg-g.drtg):'—'}</td><td>{value(g.pace40)}</td><td>{value(g.counts.two_pm,0)}/{value(g.counts.two_pa,0)}</td><td>{value(g.counts.three_pm,0)}/{value(g.counts.three_pa,0)}</td><td>{value(g.counts.reb,0)} / {value(g.counts.ast,0)} / {value(g.counts.tov,0)}</td><td>{Object.keys(g.quarters).map(q=>`Q${q} ${g.quarters[q]??'—'}:${g.opponent_quarters[q]??'—'}`).join(' · ')}</td><td title={g.reason_codes.join(', ')}>{g.quality} · {value(g.off_possessions,0)}/{value(g.def_possessions,0)} poss</td></tr>)}</tbody></table></div>{!games.length&&<SourceReason reason="NO_COMPLETED_GAMES_BEFORE_KICKOFF"/>}</div>;
 })}</Load></section>;
}

export function PlayersSection({base,window,side,finished}:{base:string;window:string;side:string;finished:boolean}){
 const {t}=useLocale();const read=useRead<CenterBlock<PlayersData>>(`${base}/players?window=${window}&side=${side}`);const [actual,setActual]=useState(finished);
 return <section className="section" data-testid="players"><div className="section-head"><h2>Players</h2>{finished&&<div className="pillbar"><button aria-pressed={!actual} className={!actual?'active':''} onClick={()=>setActual(false)}>Pregame AS-OF</button><button aria-pressed={actual} className={actual?'active':''} onClick={()=>setActual(true)}>{t('Матч','Game Boxscore')}</button></div>}</div><Load read={read}>{block=>!block.available?<div className="panel"><SourceReason reason={block.reason}/></div>:Object.entries(block.data.teams).map(([s,team])=>{
  const showActual=actual&&team.game_players.length>0;return <div className="panel section" key={s}><div className="panel-head"><h3>{team.team_name}</h3><span className="tag">{showActual?'OFFICIAL BOXSCORE':`${window} · ${side} · PREGAME`}</span></div><p className="small">{team.roster_status} · {t('Прошлый стартовый состав не является подтверждением на следующий матч.','Previous starters are not a confirmed lineup for the next game.')}</p>{actual&&!team.game_players.length&&<p className="small">{t('Boxscore игроков этого матча ещё не сохранён. Ниже показана предматчевая выборка AS-OF.','Player boxscore for this game has not been saved. Showing the pregame AS-OF sample below.')}</p>}
  <div className="table-scroll"><table className="per100-match-table"><thead><tr>{['Player','Role / status','GP','MIN','PTS','2PM/A','3PM/A','REB','AST','TOV',...(!showActual?['ON ORtg / DRtg','Net ON/OFF','Sample / quality','Profile']:[])].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{showActual?team.game_players.map(p=><tr key={p.player_id}><td>{p.player_name}<br/><span className="small">#{p.player_id} · {p.position}</span></td><td>{p.starter===true?'Starter':p.starter===false?'Bench':'—'}</td><td>1</td><td>{value(p.minutes)}</td><td>{value(p.points)}</td><td>{value(p.two_pm)}/{value(p.two_pa)}</td><td>{value(p.three_pm)}/{value(p.three_pa)}</td><td>{value(p.reb)}</td><td>{value(p.ast)}</td><td>{value(p.tov)}</td></tr>):team.players.map(p=><tr key={p.player_id}><td>{p.player_name}<br/><span className="small">#{p.player_id} · {p.position}</span></td><td>{p.injury_status||t('Последний матч: ','Last game: ')+(p.last_observed_starter===true?'starter':p.last_observed_starter===false?'bench':'unknown')}<br/><span className="small">{p.injury}</span></td><td>{p.gp}</td><td>{value(p.stats.minutes)}</td><td>{value(p.stats.points)}</td><td>{value(p.stats.two_pm)}/{value(p.stats.two_pa)}</td><td>{value(p.stats.three_pm)}/{value(p.stats.three_pa)}</td><td>{value(p.stats.reb)}</td><td>{value(p.stats.ast)}</td><td>{value(p.stats.tov)}</td><td>{value(p.onoff?.on.ortg)} / {value(p.onoff?.on.drtg)}</td><td>{value(p.onoff?.net_onoff)}</td><td>{p.onoff?`${p.onoff.games} GP · ${p.onoff.quality} · ${value(p.onoff.on.seconds_on,0)}s ON / ${value(p.onoff.off.seconds_off,0)}s OFF`:'NO_ONOFF_SOURCE'}</td><td>{p.profile_summary&&<span className="small">V2: GP {value(p.profile_summary.gp,0)} · MIN {value(p.profile_summary.minutes)} · PTS {value(p.profile_summary.points)}<br/></span>}<details><summary>{p.profile_v2?'Profile V2 · '+p.profile_status:'Canonical BX'}</summary><span className="small">{p.profile_status} · {p.input_game_ids.join(', ')}</span>{p.profile_v2&&<pre className="per100-uid small" style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{JSON.stringify(p.profile_v2,null,2)}</pre>}</details></td></tr>)}</tbody></table></div>
  {team.observed_changes&&<p className="small">{t('Изменения в наблюдаемых boxscore-списках','Observed boxscore list changes')}: +{team.observed_changes.added.join(', ')||'—'} / −{team.observed_changes.absent.join(', ')||'—'} · {team.observed_changes.basis}</p>}</div>;
 })}</Load></section>;
}

export function ResultSection({base,children}:{base:string;children?:ReactNode}){
 const read=useRead<CenterBlock<ResultData>>(`${base}/result`);return <section className="panel section" data-testid="game-overview"><h2>Result</h2>{children}<Load read={read}>{block=>!block.available?<SourceReason reason={block.reason}/>:<><div className="table-scroll"><table className="per100-match-table"><thead><tr><th>Metric</th><th>Home</th><th>Away</th></tr></thead><tbody>{[['points','Points'],['ortg','ORtg'],['drtg','DRtg'],['pace40','Pace40'],['off_possessions','OFF possessions'],['def_possessions','DEF possessions'],['seconds','Game seconds'],['two_pm','2PM'],['two_pa','2PA'],['three_pm','3PM'],['three_pa','3PA'],['ftm','FTM'],['fta','FTA'],['reb','Rebounds'],['ast','Assists'],['tov','Turnovers']].map(([key,label])=><tr key={key}><td>{label}</td>{['home','away'].map(s=>{const g=block.data.teams[s];const field=key in (g||{})?(g as unknown as Record<string,unknown>)[key]:g?.counts[key];return <td key={s}>{value(field)}</td>})}</tr>)}</tbody></table></div><p className="small">{block.data.publication_status||'PUBLICATION_STATUS_NOT_RECORDED'} · {block.source}<br/>{Object.values(block.data.teams).map(g=>`${g.side}: ${g.quality} · ${g.basis} · ${g.reason_codes.join(', ')}`).join(' / ')}</p></>}</Load></section>;
}

export function SignalsSection({base,recommendations=false}:{base:string;recommendations?:boolean}){
 const read=useRead<CenterBlock<SignalData>>(`${base}/${recommendations?'recommendations':'signals'}`);return <section className="panel section"><h2>{recommendations?'Recommendations':'Signals'}</h2><Load read={read}>{block=>!block.available?<SourceReason reason={block.reason}/>:<div className="table-scroll"><table className="per100-match-table"><thead><tr>{['Signal','Market','Side','Line','Odds','Projection','Edge','Source','Status'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{block.data.items.map((r,index)=><tr key={index}><td>{r.signal_no||r.signal_uid}</td><td>{r.market}</td><td>{r.side}</td><td>{value(r.line)}</td><td>{value(r.odds,2)}</td><td>{value(r.projection)}</td><td>{value(r.edge)}</td><td>{r.source} · {r.model_source}</td><td>{r.status}</td></tr>)}</tbody></table></div>}</Load></section>;
}

export function MetaSection({base,markets,models,profileStatus}:{base:string;markets:ReadState<CenterBlock<MarketsData>>;models:ReadState<CenterBlock<ModelsData>>;profileStatus:string}){
 return <section className="panel section"><h2>Meta</h2><div className="table-scroll"><table className="per100-match-table"><thead><tr><th>Block</th><th>Status</th><th>Source / reason</th></tr></thead><tbody><tr><td>Profiles</td><td>{profileStatus}</td><td>profile_v2 + canonical AS-OF</td></tr>{[['Markets',markets],['Models',models]].map(([name,raw])=>{const read=raw as ReadState<CenterBlock<MarketsData|ModelsData>>;return <tr key={String(name)}><td>{String(name)}</td><td>{read.error||read.data?.status||'NOT_REQUESTED'}</td><td>{read.data?.source}<br/>{read.data?.reason}</td></tr>})}</tbody></table></div><p className="small">{base} · per100_data only · league + season + game_id · AS-OF game_date &lt; kickoff</p>{models.data&&<pre className="per100-uid small" style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{JSON.stringify(models.data.data,null,2)}</pre>}</section>;
}
