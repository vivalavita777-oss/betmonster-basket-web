"use client";
import {Fragment,useEffect,useState,type ReactNode} from 'react';
import Link from 'next/link';
import {asNumber} from '@/lib/matchUtils';
import {formatNum} from '@/lib/api';
import type {CenterBlock,ReadState,PrematchData,CenterProfile,TeamFormData,HistoryGame,MarketsData,MarketQuote,ModelsData,PlayersData,M2ScenarioSeed,LineupHistory,CenterPlayer,ResultData,SignalData,HistoryPage,SavedModel,CenterRate,HistoricalSegment,HistoricalSegmentMetric,HistoricalSegmentsData} from '@/lib/per100/types';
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
export function useRead<T>(url:string|null,refreshMs=0):ReadState<T>{
 const [data,setData]=useState<T|null>(null);const [error,setError]=useState('');
 useEffect(()=>{let active=true,busy=false;setData(null);setError('');if(!url)return()=>{active=false};
  const load=()=>{if(busy||!active)return;busy=true;
   readJson(url).then(v=>{if(active){setData(v as T);setError('')}}).catch(e=>{if(active)setError(e.message)}).finally(()=>{busy=false});
  };
  const refresh=()=>{if(document.visibilityState!=='hidden')load()};load();
  const timer=refreshMs?setInterval(refresh,refreshMs):null;
  if(refreshMs){window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh)}
  return()=>{active=false;if(timer)clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)};
 },[url,refreshMs]);return {data,error};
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
  NO_COMPLETED_TEAM_HISTORY_IN_LEAGUE:['В этой лиге нет завершённых матчей команд до даты целевой игры.','No completed team games in this league before the target game.'],
  NO_PRIOR_HEAD_TO_HEAD_GAMES_IN_LEAGUE:['До даты матча в доступных сезонах этой лиги нет завершённых очных игр.','No completed head-to-head games are available in this league before the target game.'],
 };
 const words=reason?descriptions[reason]:null;return <><p>{words?t(...words):reason||'—'}</p>{reason&&<small className="small">{reason}</small>}</>;
}

const segmentTime=(s:number)=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const segmentLabel=(r:HistoricalSegment)=>`${r.period} · ${segmentTime(r.start)}–${segmentTime(r.end)}`;
const segmentTip=(m:HistoricalSegmentMetric|undefined,withQuality=true)=>m?`${m.basis}${withQuality?` · ${m.quality}`:''} · N=${m.games_used??'—'} · ${m.game_ids?.join(', ')??'—'}${m.reason_codes.length?' · '+m.reason_codes.join(', '):''}`:'—';
const sameSegmentCohort=(a:HistoricalSegmentMetric,b:HistoricalSegmentMetric)=>a.game_ids!=null&&b.game_ids!=null&&[...a.game_ids].sort().join('|')===[...b.game_ids].sort().join('|');
function segmentRegulation(rows:HistoricalSegment[],side:'for'|'against',metric:'points'|'ppp'){
 const metrics=rows.filter(r=>r.period.startsWith('Q')).map(r=>r[side].display[metric]);
 if(!metrics.length||metrics.some(m=>m.value==null||!sameSegmentCohort(m,metrics[0])))return null;
 if(metric==='points')return metrics.reduce((s,m)=>s+m.value!,0);
 if(metrics.some(m=>m.numerator==null||m.denominator==null))return null;
 const denominator=metrics.reduce((s,m)=>s+m.denominator!,0);
 return denominator>0?metrics.reduce((s,m)=>s+m.numerator!,0)/denominator:null;
}

export function SegmentsSection({base,home,away}:{base:string;home:string;away:string}){
 const {t}=useLocale();const [teamSide,setTeamSide]=useState<'home'|'away'>('home');
 const [width,setWidth]=useState('300');const [period,setPeriod]=useState('all');
 const [window,setWindow]=useState('season');const [venue,setVenue]=useState('all');
 const [metric,setMetric]=useState('points');const [selected,setSelected]=useState<string|null>(null);
 const response=useRead<CenterBlock<HistoricalSegmentsData>>(`${base}/segments?team_side=${teamSide}&window_sec=${width}&window=${window}&side=${venue}`);
 // Never display a previous team, grid or cohort while the new request mounts.
 const read={...response,data:response.data?.data.team_side===teamSide&&response.data.data.window_sec===width&&response.data.data.window===window&&response.data.data.side===venue?response.data:null};
 const windowLabels:Record<string,string>={season:'Season',last5:'L5',last10:'L10'};
 const venueLabels:Record<string,string>={all:'Overall',home:'Home',away:'Away'};
 const labels:Record<string,string>={points:t('Очки / матч','Points per game'),ppp:'PPP',two:'2PT%',three:'3PT%',seconds:t('Сек / владение','Sec / possession')};
 const digits=metric==='ppp'?3:1;
 const metricTooltip=(m:HistoricalSegmentMetric|undefined,side:string)=>`${side} · ${segmentTip(m,read.data?.data.quality_available!==false)}${m?.numerator!=null?`\n${t('Сумма','Sum')}: ${value(m.numerator,2)}`:''}${m?.denominator!=null?` · ${m.basis==='POSSESSION_END'?t('Владений','Possessions'):t('Знаменатель','Denominator')}: ${value(m.denominator,0)}`:''}${m?.observations!=null?`\n${t('Владений с известной длительностью','Possessions with known duration')}: ${value(m.observations,0)}`:''}`;
 const metricPair=(r:HistoricalSegment,key:string,precision=1)=><td key={key}>{(['for','against'] as const).map((s,index)=><Fragment key={s}>{index>0?' / ':''}<span tabIndex={0} title={metricTooltip(r[s].display[key],s==='for'?'Team':'Opp')}>{value(r[s].display[key]?.value,precision)}</span></Fragment>)}</td>;
 const choices=(options:Array<[string,string]>,current:string,change:(v:string)=>void,label?:string)=> <div className="segButtonGroup" role="group" aria-label={label}>{options.map(([v,label])=><button type="button" key={v} className={'segChoice'+(current===v?' isActive':'')} aria-pressed={current===v} onClick={()=>change(v)}>{label}</button>)}</div>;
 return <section className="panel segRoot" data-testid="historical-segments">
  <div className="segTop"><div><h2>{t('Отрезки · PBP','Segments · PBP')}</h2><div className="segLead">{t('Профиль предыдущих игр команды до начала этого матча. Очки за игру, результативность владений и реализация бросков.','Team history before this game. Points per game, possession efficiency and shot accuracy.')}</div></div></div>
  <div className="segControls">
   <div className="segControlLine"><span className="segLabel">{t('Команда','Team')}</span>{choices([['home',home],['away',away]],teamSide,v=>{setTeamSide(v as 'home'|'away');setPeriod('all');setSelected(null)})}</div>
   <div className="segControlLine"><span className="segLabel">{t('Выборка','Sample')}</span>{choices(Object.entries(windowLabels),window,v=>{setWindow(v);setPeriod('all');setSelected(null)},'Segments window')}<span className="segVenueLabel">{t('Площадка','Venue')}</span>{choices(Object.entries(venueLabels),venue,v=>{setVenue(v);setPeriod('all');setSelected(null)},'Segments venue')}</div>
   <div className="segControlLine"><span className="segLabel">{t('Размер отрезка','Segment size')}</span>{choices([['quarter',t('Четверть','Quarter')],['300','5:00'],['200','3:20'],['120','2:00']],width,v=>{setWidth(v);setSelected(null)})}</div>
   <div className="segControlLine"><span className="segLabel">{t('Период','Period')}</span>{choices([['all',t('Все Q1–Q4','All Q1–Q4')],...(read.data?.data.periods||[]).map(p=>[p,p] as [string,string])],period,v=>{setPeriod(v);setSelected(null)})}</div>
   <div className="segControlLine"><span className="segLabel">{t('Показатель','Metric')}</span>{choices(Object.entries(labels),metric,setMetric)}</div>
  </div>
  <Load read={read}>{block=>{
   const data=block.data;if(!block.available)return <div className="empty" role="status"><p>{block.reason==='NO_HISTORY_IN_SELECTED_SLICE'?t('В выбранной выборке до начала этого матча нет игр.','There are no games in this selection before tipoff.'):t('Готовый предматчевый PBP-срез для этой выборки недоступен. История игр может существовать отдельно.','A saved pregame PBP snapshot is unavailable for this selection. Game history may exist separately.')}</p><SourceReason reason={block.reason}/></div>;
   const rows=data.rows.filter(r=>period==='all'?r.period.startsWith('Q'):r.period===period);
   const chosen=rows.find(r=>r.name===selected)||rows[0];
   const numeric=rows.flatMap(r=>[r.for.display[metric].value,r.against.display[metric].value]).filter((v):v is number=>v!=null&&Number.isFinite(v));
   const cap=['two','three'].includes(metric)?100:Math.max(1,...numeric)*1.11;
   const pf=segmentRegulation(data.rows,'for','points'),pa=segmentRegulation(data.rows,'against','points');
   const pairedPoints=data.rows.filter(r=>r.period.startsWith('Q')).every(r=>sameSegmentCohort(r.for.display.points,r.against.display.points));
   const margin=pf!=null&&pa!=null&&pairedPoints?pf-pa:null;
   const meta=data.provenance;
   const n=data.sample?.games_available;
   const pppFor=segmentRegulation(data.rows,'for','ppp'),pppAgainst=segmentRegulation(data.rows,'against','ppp');
   const quality=(r:HistoricalSegment)=>{const grades=['for','against'].flatMap(s=>Object.values(r[s as 'for'|'against'].display).filter(m=>m.value!=null).map(m=>m.quality));return grades.sort((a,b)=>'ABCD'.indexOf(b)-'ABCD'.indexOf(a))[0]||'—'};
   const details:Array<[string,(s:'for'|'against')=>string,string,((s:'for'|'against')=>HistoricalSegmentMetric|undefined)?]>=[
    [labels.points,s=>value(chosen?.[s].display.points.value,2),'EVENT_TIME'],
    ['PPP',s=>value(chosen?.[s].display.ppp.value,3),'POSSESSION_END'],
    ['2PM / 2PA',s=>`${value(chosen?.[s].event_time.fgm_2.value,0)} / ${value(chosen?.[s].event_time.fga_2.value,0)}`,'EVENT_TIME · Σ'],
    ['3PM / 3PA',s=>`${value(chosen?.[s].event_time.fgm_3.value,0)} / ${value(chosen?.[s].event_time.fga_3.value,0)}`,'EVENT_TIME · Σ'],
    ['FTM / FTA',s=>`${value(chosen?.[s].event_time.ftm.value,0)} / ${value(chosen?.[s].event_time.fta.value,0)}`,'EVENT_TIME · Σ'],
    [t('Завершённые владения','Completed possessions'),s=>value(chosen?.[s].possession_end.completed_possessions.value,0),'POSSESSION_END · Σ'],
    [labels.seconds,s=>value(chosen?.[s].display.seconds.value,2),'POSSESSION_END',s=>chosen?.[s].display.seconds],
    [t('Медиана длительности, с','Median duration, s'),s=>value(chosen?.[s].possession_end.completed_duration_median_sec?.value,2),'POSSESSION_END',s=>chosen?.[s].possession_end.completed_duration_median_sec],
    [t('P25 длительности, с','P25 duration, s'),s=>value(chosen?.[s].possession_end.completed_duration_p25_sec?.value,2),'POSSESSION_END',s=>chosen?.[s].possession_end.completed_duration_p25_sec],
    [t('P75 длительности, с','P75 duration, s'),s=>value(chosen?.[s].possession_end.completed_duration_p75_sec?.value,2),'POSSESSION_END',s=>chosen?.[s].possession_end.completed_duration_p75_sec],
    [t('Очки завершённых владений','Points in completed possessions'),s=>value(chosen?.[s].possession_end.settled_possession_points.value,0),'POSSESSION_END · Σ'],
    [t('Время контроля внутри окна, с','Control time inside window, s'),s=>value(chosen?.[s].overlap.offense_control_seconds_in_window.value,0),'OVERLAP · Σ'],
    ...([['made_fg_ending',t('Завершение: попадание','Ending: made field goal')],['missed_def_reb_ending',t('Завершение: промах и подбор защиты','Ending: miss and defensive rebound')],['ft_ending',t('Завершение: штрафные','Ending: free throws')],['turnover_ending',t('Завершение: потеря','Ending: turnover')],['other_ending',t('Завершение: прочее','Ending: other')]] as Array<[string,string]>).map(([key,label]):[string,(s:'for'|'against')=>string,string,(s:'for'|'against')=>HistoricalSegmentMetric|undefined]=>[label,s=>value(chosen?.[s].possession_end[key]?.value,0),'POSSESSION_END · Σ',s=>chosen?.[s].possession_end[key]]),
   ];
   return <>
    <p className="segLead" data-testid="segments-sample">{data.team_name} · AS-OF #{meta?.target_game_id} · {windowLabels[data.window]} · {venueLabels[data.side]} · N={n??'—'} · {t('Сезон','Season')} {block.identity.season}</p>
    {data.warnings.length>0&&<div className="segWarning" role="status">{data.warnings.includes('SOURCE_FINGERPRINT_CHANGED')?t('Исходные матчевые агрегаты обновились после формирования этого среза. Здесь показан сохранённый AS-OF; требуется обновление командного агрегата.','Source game aggregates changed after this snapshot was generated. These are saved AS-OF values; the team aggregate needs refreshing.'):t('Часть исходных данных имеет предупреждения. Доступные метрики показаны с их качеством; выборка и причины — в деталях.','Some source data carries warnings. Available metrics retain their quality; samples and reasons are in the details.')} <span className="small">{data.warnings.join(' · ')}</span></div>}
    {data.rows.some(r=>(['for','against'] as const).some(s=>r[s].display.ppp.reason_codes.includes('NONCANONICAL_GAP_MARKER_PRESENT')))&&<p className="segLead">{t('Поток владений частичный: PPP и время относятся только к сохранённым завершённым владениям. Это может быть небольшая часть истории; число владений указано в деталях.','The possession flow is partial: PPP and duration describe only saved completed possessions. This may be a small part of the history; possession counts are shown in the details.')}</p>}
    <div className="segStats">
     {[[t('Очки команды / игру','Team points / game'),value(pf,2)],[t('Пропущено / игру','Allowed points / game'),value(pa,2)],[t('Разница / игру','Margin / game'),value(margin,2)],['PPP Team / Opp',`${value(pppFor,3)} / ${value(pppAgainst,3)}`]].map(([label,v])=><div className="segStat" key={label}><div className="lab">{label}</div><div className="num">{v}</div><div className="sub">Q1–Q4 · {t('без OT · единая выборка','OT excluded · paired sample')}</div></div>)}
    </div>
    <div className="segSectionBar"><h3>{t('Профиль отрезков','Segments profile')}</h3><small>{data.team_name} · {labels[metric]} · {rows.length}</small></div>
    <details className="segDataDetails"><summary>{t('Все метрики по отрезкам · таблица','All segment metrics · table')}</summary><div className="inner mc-table-scroll"><table className="segMetricsTable"><caption className="small">{t('Team / Opp · Sec/Poss — секунды на завершённое владение; TOV/OREB/DREB/AST/Fouls — средние за игру. Сумма и выборка — при наведении на значение.','Team / Opp · Sec/Poss is seconds per completed possession; TOV/OREB/DREB/AST/Fouls are per-game averages. Hover over a value for totals and samples.')}</caption><thead><tr>{['Segment','N Team/Opp','PF / G','PA / G','PPP','2PT%','3PT%','Sec/Poss','TOV','OREB','DREB','AST','Fouls',...(data.quality_available!==false?['Quality']:[])].map((h,index)=><th key={h}>{h}{index>=4&&index<=12&&<><br/><small>Team/Opp</small></>}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.name} className={chosen?.name===r.name?'active':''}><td>{segmentLabel(r)}</td><td>{r.for.display.points.games_used??'—'}/{r.against.display.points.games_used??'—'}</td><td>{value(r.for.display.points.value,2)}</td><td>{value(r.against.display.points.value,2)}</td>{['ppp','two','three','seconds','tov','oreb','dreb','ast','fouls'].map(k=>metricPair(r,k,k==='ppp'?3:1))}{data.quality_available!==false&&<td><span className="segQuality">{quality(r)}</span></td>}</tr>)}</tbody></table></div></details>
    {!rows.length&&<div className="empty">{t('Для этого периода нет сохранённых отрезков.','No saved segments for this period.')}</div>}
    <div className="segCards">{rows.map(r=>{
     const a=r.for.display.points,b=r.against.display.points;
     const delta=a.value!=null&&b.value!=null&&sameSegmentCohort(a,b)?a.value-b.value:null;
     return <button type="button" key={r.name} className={'segCard'+(chosen?.name===r.name?' selected':'')} aria-label={segmentLabel(r)} aria-pressed={chosen?.name===r.name} onClick={()=>setSelected(r.name)}>
      <div className="segCardTop"><span className="part">{segmentLabel(r)}</span><span className="coverage">N={r.for.display[metric].games_used??'—'}/{r.against.display[metric].games_used??'—'}</span></div><div className="mid">{labels[metric]}{['ppp','seconds'].includes(metric)?` · ${t('владений','poss')}: ${r.for.display[metric].denominator??'—'}/${r.against.display[metric].denominator??'—'}`:''}</div>
      <div className="segBars">{(['for','against'] as const).map(s=>{const m=r[s].display[metric];return <div className="segBarRow" key={s} title={segmentTip(m,read.data?.data.quality_available!==false)}><label>{s==='for'?'Team':'Opp'}</label><div className="segTrack"><span className={'segFill'+(s==='against'?' against':'')} style={{width:m.value==null?'0':`${Math.max(0,Math.min(100,m.value/cap*100))}%`}}/></div><b>{value(m.value,digits)}</b></div>})}</div>
      <div className="segCardFooter"><span>{t('Разница очков / игру','Point margin / game')}</span><span className={'delta '+(delta!=null&&delta>=0?'up':'down')}>{delta!=null&&delta>0?'+':''}{value(delta)}</span></div>
     </button>
    })}</div>
    {chosen&&<div className="segDetailBox" data-testid="segment-details"><div className="segDetailTop"><strong>{t('Детали: ','Segment details: ')}{segmentLabel(chosen)}</strong><span className="muted">Team / Opp {data.quality_available!==false&&<>· <span className="segQuality">{quality(chosen)}</span></>}</span></div><div className="segDetailGrid">{details.map(([label,fn,basis,source])=><div className="segDetailVal" key={label}><small>{label}</small><b title={source?metricTooltip(source('for'),'Team')+'\n'+metricTooltip(source('against'),'Opp'):undefined}>{fn('for')} / {fn('against')}</b><em>{basis}</em></div>)}</div>
     <details className="segExplanation"><summary>{t('Выборка показателей','Metric samples')}</summary>{(['for','against'] as const).map(s=><div key={s}><b>{s==='for'?'Team':'Opp'}</b>{Object.entries({...chosen[s].event_time,...chosen[s].possession_end,...chosen[s].overlap}).map(([k,m])=><div key={k} title={segmentTip(m,read.data?.data.quality_available!==false)}>{k}: {value(m.value,3)} {data.quality_available!==false&&<>· {m.quality}</>} · N={m.games_used??'—'}{m.numerator!=null&&m.denominator!=null?` · ${m.numerator} / ${m.denominator}`:''}{m.reason_codes.length?' · '+m.reason_codes.join(', '):''}</div>)}</div>)}</details>
    </div>}
    <details className="segDataDetails"><summary>{t('Источник и AS-OF','Source and AS-OF')}</summary><div className="inner segExplanation"><p>{t('До начала матча','Before tipoff')}: {meta?.history_cutoff_at} · {t('PBP-срез сформирован','PBP snapshot generated')}: {meta?.generated_at||'—'} · {t('Профиль сформирован','Profile generated')}: {meta?.profile_generated_at||'—'}</p><p>Game IDs: {meta?.source_game_ids.join(', ')}</p><p>{meta?.contract_version} · {meta?.aggregation_version} · {meta?.publication_status} · {meta?.freshness}</p><p>{meta?.aggregation_fingerprint}</p><p>{t('Очки и броски — EVENT_TIME. PPP и длительность — POSSESSION_END; PPP использует владения с известными очками, длительность — владения с известным временем. Контроль мяча — OVERLAP. Сетки 120/200/300 не суммируются между собой.','Points and shots use EVENT_TIME. PPP and duration use POSSESSION_END; PPP uses possessions with known points, duration uses possessions with known duration. Control time uses OVERLAP. Never add 120/200/300 grids together.')}</p></div></details>
   </>;
  }}</Load>
 </section>;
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
 return <section className="section" data-testid="pregame-profiles"><div className="section-head"><div><span className="eyebrow">AS-OF · {t('Целевой матч исключён','Target game excluded')}</span><h2>{t('Команды до матча','Teams before tipoff')} #{gameId}</h2></div><ProfileControls {...{window,side,onWindow,onSide}}/></div><Load read={read}>{block=><div className="grid2">{Object.entries(block.data.teams).map(([s,p])=><ProfileCard key={s} profile={p} nba={block.identity.league_id===20}/>)}</div>}</Load></section>;
}

function ProfileCard({profile:p,nba=false}:{profile:CenterProfile;nba?:boolean}){
 const {t}=useLocale();const o=p.overview;
 return <div className="panel" data-testid="team-profile-card"><div className="panel-head"><h3>{p.team_name}</h3><span className="tag">GP {value(o.gp,0)}</span></div>{!p.available?<SourceReason reason={p.reason}/>:<><div className="stats-grid per100-metrics">{[['ortg','ORtg'],['drtg','DRtg'],['net_rtg','NetRtg'],[nba?'pace48_shared':'pace40_shared',nba?'Pace48 shared':'Pace40 shared']].map(([key,label])=><div className="kpi" key={key} title={JSON.stringify(p.paired_rates[key])}><div className="key">{label}</div><div className="value">{value(o[key])}</div><div className="small">{p.paired_rates[key]?.quality||'—'} · N={p.paired_rates[key]?.games_used??o.games_used} · {t('суммы числителей / знаменателей','pooled numerators / denominators')}</div></div>)}</div><div className="stats-grid per100-metrics" style={{marginTop:12}}>{[['pts','PPG'],['opp_pts','Opp PPG'],['two_p_pct','2PT%'],['three_p_pct','3PT%']].map(([key,label])=><div className="kpi" key={key}><div className="key">{label}</div><div className="value">{key.endsWith('_pct')?pct(o[key]):value(o[key])}</div></div>)}</div>{['efg_pct','ts_pct','orb_pct','ftr','ast_tov','tov_per100'].some(k=>o[k]!=null)&&<p className="small">{[['efg_pct','eFG%'],['ts_pct','TS%'],['orb_pct','ORB%'],['ftr','FTr'],['ast_tov','AST/TOV'],['tov_per100','TOV/100']].filter(([key])=>o[key]!=null).map(([key,label])=>`${label} ${key.endsWith('_pct')?pct(o[key]):value(o[key])}`).join(' · ')}</p>}<p className="small">{p.source==='PROFILE_V2_SNAPSHOT'?'Profile V2':t('AS-OF из сохранённых канонических статистик','AS-OF from saved canonical statistics')} · {String(o.basis||'—')}</p><details><summary className="small">{t('Источник, выборка и актуальность','Source, sample and freshness')}</summary><p className="small">AS-OF: {date(p.history_cutoff_at)} · {p.input_game_ids.join(', ')}</p><p className="small">{p.snapshot_reason||'COMPLETE_TO_KICKOFF'} · {p.source_fingerprint.slice(0,16)}</p>{p.source_snapshot&&<pre className="per100-uid small" style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{JSON.stringify(p.source_snapshot,null,2)}</pre>}</details></>}</div>;
}

export type Venue='all'|'home'|'away';
export type MarketWindow='season'|'last3'|'last5'|'last10';
const outcomeSide=(side:string)=>{const s=side.toUpperCase();return ['HOME','1'].includes(s)?'HOME':['AWAY','2'].includes(s)?'AWAY':['OVER','O'].includes(s)?'OVER':['UNDER','U'].includes(s)?'UNDER':s};
function marketKind(raw:string){
 const k=raw.toLowerCase().replace(/[^a-z0-9]/g,'');
 if(k.includes('moneyline')||k==='winner'||k==='1x2')return'moneyline';
 if(k.includes('handicap')||k==='spread')return'handicap';
 const two=k.includes('2points')||k.includes('twopoints')||k.includes('two')||k.startsWith('2pm')||k.includes('fg2m');
 const three=k.includes('3points')||k.includes('threepoints')||k.includes('three')||k.startsWith('3pm')||k.includes('fg3m');
 const isHome=k.includes('teamtotalhome')||k.endsWith('it1');const isAway=k.includes('teamtotalaway')||k.endsWith('it2');
 if(two)return isHome?'two_home':isAway?'two_away':k.includes('total')?'two_total':'unknown';
 if(three)return isHome?'three_home':isAway?'three_away':k.includes('total')?'three_total':'unknown';
 if(k==='teamtotalhome'||k==='itt1')return'team_total_home';
 if(k==='teamtotalaway'||k==='itt2')return'team_total_away';
 if(k==='total'||k==='totals'||k==='gametotal')return'total';
 return'unknown';
}
function marketSourceRows(rows:MarketQuote[],kind:string,side?:string){
 const candidates=rows.filter(r=>r.period.toUpperCase()==='FT'&&marketKind(r.market)===kind&&r.status!=='DATA_QUALITY_BLOCKED'&&r.quality_reason==null&&(!side||outcomeSide(r.side)===outcomeSide(side)));
 for(const source of ['Fonbet','OddsPortal']){
  const subset=candidates.filter(r=>r.source===source);if(!subset.length)continue;
  const books=new Set(subset.map(r=>r.bookmaker));if(source==='OddsPortal'&&books.size!==1)continue;
  return subset;
 }
 return [];
}
function marketQuote(rows:MarketQuote[],kind:string,side:string){
 const wanted=outcomeSide(side);const options=marketSourceRows(rows,kind,wanted);
 const unique=[...new Map(options.map(r=>[`${r.line??'na'}:${r.odds??'na'}:${r.bookmaker}`,r])).values()];
 return unique.length===1?unique[0]:null;
}
function latestUpdate(rows:MarketQuote[],field:'quote_at'|'fetched_at'='quote_at'){
 const dates=rows.map(r=>r[field]).filter((v):v is string=>Boolean(v)).map(v=>new Date(v)).filter(d=>Number.isFinite(d.getTime()));
 return dates.sort((a,b)=>b.getTime()-a.getTime())[0]||null;
}
function formatMSK(d:Date|null,lang:'ru'|'en'){
 return d?`${new Intl.DateTimeFormat(lang==='ru'?'ru-RU':'en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Europe/Moscow'}).format(d)} MSK`:null;
}
function sampleGames(team:TeamFormData['teams']['home']|undefined,venue:Venue,window:MarketWindow,season?:string){
 const rows=team?.history||team?.recent_games||[];const seasonRows=season?rows.filter(g=>g.season===season):rows;const filtered=seasonRows.filter(g=>venue==='all'||g.side===venue);
 return window==='season'?filtered:filtered.slice(0,Number(window.replace('last','')));
}
function historyValue(g:HistoryGame,kind:string){
 const own=g.counts||{},opp=g.opponent_counts||{};
 if(kind==='points')return g.points;
 if(kind==='it')return g.points;
 if(kind==='total')return g.points==null||g.opp_points==null?null:g.points+g.opp_points;
 if(kind==='margin')return g.points==null||g.opp_points==null?null:g.points-g.opp_points;
 if(kind==='two_home')return own.two_pm;
 if(kind==='three_home')return own.three_pm;
 if(kind==='two_total')return own.two_pm==null||opp.two_pm==null?null:own.two_pm+opp.two_pm;
 if(kind==='three_total')return own.three_pm==null||opp.three_pm==null?null:own.three_pm+opp.three_pm;
 return null;
}
function hitCount(games:HistoryGame[],kind:string,line:number|null){
 if(line==null)return{over:0,under:0,push:0,n:0,cover:0};
 const vals=games.map(g=>kind==='spread'?((historyValue(g,'margin')??NaN)+line):historyValue(g,kind)).filter((v):v is number=>v!=null&&Number.isFinite(v));
 return{over:vals.filter(v=>v>line).length,under:vals.filter(v=>v<line).length,push:vals.filter(v=>v===line).length,
  cover:vals.filter(v=>kind==='spread'?v>0:v>line).length,n:vals.length};
}
function rowsBeforeKickoff(rows:MarketQuote[],kickoff:string|null|undefined){
 if(!kickoff)return rows;
 const end=new Date(kickoff).getTime();if(!Number.isFinite(end))return rows;
 return rows.filter(r=>r.source!=='Fonbet'||!r.quote_at||new Date(r.quote_at).getTime()<end);
}
export function MarketHero({read,side,kickoff}:{read:ReadState<CenterBlock<MarketsData>>;side:'HOME'|'AWAY';kickoff?:string|null}){
 const rows=rowsBeforeKickoff(read.data?.data.rows||[],kickoff);const quote=marketQuote(rows,'moneyline',side);
 return <span className="mc-moneyline-odd" aria-label={`${side} moneyline odds`}>{quote?value(quote.odds,2):'—'}</span>;
}

function MarketTable({rows,entries,shared,teams,teamGames}:{rows:MarketQuote[];entries:Array<{label:string;kind:string;side?:'HOME'|'AWAY';coverageKind:string}>;shared?:boolean;teams?:Array<{name:string;games:HistoryGame[]}>;teamGames?:HistoryGame[]}){
 const {t}=useLocale();
 const quoteFor=(kind:string,side:string)=>marketQuote(rows,kind,side);
 const oddsText=(q:MarketQuote|null)=>q?.odds==null?'—':value(q.odds,2);
 const countText=(kind:string,line:number|null,side:string,teamGames?:HistoryGame[])=>{
  if(shared&&teams){return <span className="mc-shared-count" title={teams.map(x=>x.name).join(' · ')}>{teams.map(team=>{const c=hitCount(team.games,kind,line);const initials=team.name.trim().split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase();return <span key={team.name}>{initials} <b>{c.n?`${side==='OVER'?c.over:c.under}/${c.n}`:'—'}</b></span>})}</span>}
  const c=hitCount(teamGames||[],kind,line);return c.n?`${side==='OVER'?c.over:c.under}/${c.n}`:'—';
 };
 return <div className="mc-table-scroll"><table className="mc-market-table"><thead><tr>{[t('Рынок','Market'),t('Линия','Line'),t('Больше · кф','Over · odds'),t('Меньше · кф','Under · odds')].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{entries.map(entry=>{
  const qOver=quoteFor(entry.kind,'OVER');let qUnder=quoteFor(entry.kind,'UNDER');
  if(qOver&&qUnder&&qOver.line!==qUnder.line)qUnder=null;
  const spread=entry.kind==='handicap';const spreadQuote=quoteFor('handicap',entry.side||'HOME');
  const line=spread?spreadQuote?.line??null:qOver?.line??qUnder?.line??null;
  const games=entry.side?teamGames||[]:[];
  const marketLabel=entry.label==='Spread'?t('Фора','Spread'):entry.label==='Total'?t('Итого','Total'):entry.label;
  if(spread){const c=hitCount(games,'spread',line);return <tr key={entry.label}><th scope="row">{marketLabel}</th><td>{line==null?'—':`${line>0?'+':''}${value(line)}`}</td><td colSpan={2}><span className="mc-spread-cover">{t('Покрытие','Cover')} <b>{c.n?`${c.cover}/${c.n}`:'—'}</b><span>{oddsText(spreadQuote)}</span></span></td></tr>}
  const totalLine=line;const overCount=countText(entry.coverageKind,totalLine,'OVER',games);const underCount=countText(entry.coverageKind,totalLine,'UNDER',games);
  const quoteCell=(count:ReactNode,q:MarketQuote|null)=> <span className="mc-market-quote"><b className="mc-hit-count">{count}</b><span>{oddsText(q)}</span></span>;
  return <tr key={entry.label}><th scope="row">{marketLabel}</th><td>{totalLine==null?'—':value(totalLine)}</td><td>{quoteCell(overCount,qOver)}</td><td>{quoteCell(underCount,qUnder)}</td></tr>;
 })}</tbody></table></div>;
}

export function LineMarketsSection({markets,teamForm,venues,coverageWindow,onCoverageWindow,kickoff,homeTeam,awayTeam}:{markets:ReadState<CenterBlock<MarketsData>>;teamForm:ReadState<CenterBlock<TeamFormData>>;venues:Record<'home'|'away',Venue>;coverageWindow:MarketWindow;onCoverageWindow:(v:MarketWindow)=>void;kickoff?:string|null;homeTeam?:string;awayTeam?:string}){
 const {t,lang}=useLocale();const rows=rowsBeforeKickoff(markets.data?.data.rows||[],kickoff);const data=teamForm.data?.data;const season=markets.data?.identity.season||teamForm.data?.identity.season;
 const home=sampleGames(data?.teams.home,venues.home,coverageWindow,season),away=sampleGames(data?.teams.away,venues.away,coverageWindow,season);
 const hName=data?.teams.home.team_name||homeTeam||t('Домашняя команда','Home team');
 const aName=data?.teams.away.team_name||awayTeam||t('Гостевая команда','Away team');
 const update=formatMSK(latestUpdate(rows),lang);
 const fetched=formatMSK(latestUpdate(rows,'fetched_at'),lang);
 const seasonGames=(team:TeamFormData['teams']['home']|undefined,venue:Venue)=>sampleGames(team,venue,'season',season);
 const minimum=Math.min(seasonGames(data?.teams.home,venues.home).length,seasonGames(data?.teams.away,venues.away).length);
 const windows:Array<[MarketWindow,string]>=[['season',t('Сезон','Season')],...[3,5,10].filter(n=>minimum>=n).map(n=>[`last${n}` as MarketWindow,t(`Посл. ${n}`,`Last ${n}`)] as [MarketWindow,string])];
 const homeMarketRows=rows,awayMarketRows=rows;
 return <section className="panel section mc-line-markets" data-testid="line-markets"><div className="mc-line-toolbar"><h2>{t('Котировки и покрытие','Line markets and coverage')}</h2><div className="mc-line-tools"><span>{update?t(`Обновлено ${update}`,`Updated ${update}`):fetched?t(`Получено ${fetched} · время обновления не передано`,`Captured ${fetched} · quote update time unavailable`):t('Время обновления не записано','Update time not recorded')}</span><label><span>{t('Покрытие','Coverage')}</span><select aria-label="Coverage window" value={coverageWindow} onChange={e=>onCoverageWindow(e.target.value as MarketWindow)}>{windows.map(([v,label])=><option value={v} key={v}>{label}</option>)}</select></label></div></div>
  {markets.error?<div className="empty" role="alert">{t('Котировки не удалось загрузить','Markets could not be loaded')}: HTTP {markets.error}</div>:!markets.data?<p role="status">{t('Загрузка котировок…','Loading markets…')}</p>:<>
   {!markets.data.available&&<div className="empty" role="status">{t('Для этого матча нет однозначно подтверждённых котировок.','No unambiguous verified quotes are available for this game.')}</div>}
   {!teamForm.data&&!teamForm.error&&<p className="mc-coverage-status" role="status">{t('Загрузка истории для расчёта покрытия…','Loading history for coverage…')}</p>}
   {teamForm.error&&<div className="empty" role="status">{t('Котировки загружены, но историю для покрытия получить не удалось','Quotes loaded, but historical coverage could not be loaded')}: HTTP {teamForm.error}</div>}
   <div className="mc-market-cards">
    {[{name:hName,side:'HOME' as const,games:home,entries:[{label:'Spread',kind:'handicap',side:'HOME' as const,coverageKind:'spread'},{label:'IT',kind:'team_total_home',side:'HOME' as const,coverageKind:'points'},{label:'2P',kind:'two_home',side:'HOME' as const,coverageKind:'two_home'},{label:'3P',kind:'three_home',side:'HOME' as const,coverageKind:'three_home'}]},{name:aName,side:'AWAY' as const,games:away,entries:[{label:'Spread',kind:'handicap',side:'AWAY' as const,coverageKind:'spread'},{label:'IT',kind:'team_total_away',side:'AWAY' as const,coverageKind:'points'},{label:'2P',kind:'two_away',side:'AWAY' as const,coverageKind:'two_home'},{label:'3P',kind:'three_away',side:'AWAY' as const,coverageKind:'three_home'}]}].map(team=><article className="mc-market-card" key={team.side}><h3>{team.name}</h3><MarketTable rows={team.side==='HOME'?homeMarketRows:awayMarketRows} entries={team.entries} teamGames={team.games}/></article>)}
    <article className="mc-market-card mc-game-markets"><h3>{t('Матчевые тоталы','Game totals')}</h3><MarketTable rows={rows} shared teams={[{name:hName,games:home},{name:aName,games:away}]} entries={[{label:'Total',kind:'total',coverageKind:'total'},{label:'2P',kind:'two_total',coverageKind:'two_total'},{label:'3P',kind:'three_total',coverageKind:'three_total'}]}/></article>
   </div>
  </>}
  </section>;
}

const mean=(xs:Array<number|null|undefined>)=>{const a=xs.filter((x):x is number=>x!=null&&Number.isFinite(x));return a.length?a.reduce((s,x)=>s+x,0)/a.length:null};
const sd=(xs:Array<number|null|undefined>)=>{const a=xs.filter((x):x is number=>x!=null&&Number.isFinite(x));if(a.length<2)return null;const m=a.reduce((s,x)=>s+x,0)/a.length;return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1));};
const dateOnly=(s:string|null|undefined)=>s?String(s).slice(0,10):'—';
const paired=(own:number|null|undefined,opp:number|null|undefined)=>`${value(own,0)}/${value(opp,0)}`;
const pctValue=(x:number|null|undefined)=>x==null?'—':`${value(x*100)}%`;
const signed=(x:number)=>`${x>0?'+':''}${value(x)}`;
function windowsFor(games:HistoryGame[]){return [...[3,5,10].filter(n=>games.length>=n).map(n=>[`Last ${n}`,games.slice(0,n)] as [string,HistoryGame[]]),...(games.length?[['Season',games] as [string,HistoryGame[]]]:[])];}
function periodPairs(g:HistoryGame,keys:string[]):{team:number;opp:number}|null{const own=keys.map(k=>g.quarters[k]),opp=keys.map(k=>g.opponent_quarters[k]);if(own.some(v=>v==null)||opp.some(v=>v==null))return null;const teamValues=own as number[],oppValues=opp as number[];return{team:teamValues.reduce((s,v)=>s+v,0),opp:oppValues.reduce((s,v)=>s+v,0)};}
function periodSummary(games:HistoryGame[],keys:string[]){const pairs=games.map(g=>periodPairs(g,keys)).filter((x):x is {team:number;opp:number}=>x!==null);const stats=[['Team',pairs.map(x=>x.team)],['Opp',pairs.map(x=>x.opp)],['Total',pairs.map(x=>x.team+x.opp)]] as const;return{n:pairs.length,stats};}
const colTips:Record<string,[string,string]>={
 PF:['Очки выбранной команды за матч.','Points scored by the selected team.'],PA:['Очки соперника за матч.','Opponent points per game.'],Total:['Сумма очков обеих команд.','Combined points by both teams.'],Margin:['Очки команды минус очки соперника.','Team points minus opponent points.'],
 '2PM/A':['Реализованные / выполненные двухочковые броски.','Two-point makes / attempts.'],'3PM/A':['Реализованные / выполненные трёхочковые броски.','Three-point makes / attempts.'],'Opp 2PM/A':['Двухочковые броски соперника: попадания / попытки.','Opponent two-point makes / attempts.'],'Opp 3PM/A':['Трёхочковые броски соперника: попадания / попытки.','Opponent three-point makes / attempts.'],OREB:['Подборы в нападении выбранной команды.','Offensive rebounds by the selected team.'],DREB:['Подборы в защите выбранной команды.','Defensive rebounds by the selected team.'],REB:['Все подборы выбранной команды.','Total rebounds by the selected team.'],'Opp OREB':['Подборы соперника в нападении.','Opponent offensive rebounds.'],'Opp DREB':['Подборы соперника в защите.','Opponent defensive rebounds.'],'Opp REB':['Все подборы соперника.','Opponent total rebounds.'],AST:['Результативные передачи.','Assists.'],TOV:['Потери мяча.','Turnovers.'],Fouls:['Персональные фолы.','Personal fouls.'],
 Date:['Дата матча из сохранённой записи.','Game date from the saved record.'],Side:['Площадка относительно выбранной команды.','Venue from the selected team’s perspective.'],Opponent:['Соперник в этой игре.','Opponent in this game.'],Score:['Счёт выбранной команды и соперника.','Selected team score and opponent score.'],Win:['W — победа, L — поражение, P — ничья.','W = win, L = loss, P = tie.'],12:['Сохранённый коэффициент на победу команды.','Saved moneyline odds for the team.'],Pace:['Готовое значение dual_metrics_v3.pbp.Pace.','Saved dual_metrics_v3.pbp.Pace value.'],'Off/Def s':['Среднее число секунд на атакующее / защитное владение из PBP.','Saved PBP mean offensive / defensive possession seconds.'],Spread:['Фора команды; число в скобках — результат минус линия.','Team handicap; the value in brackets is result minus line.'],IT:['Индивидуальный тотал; в скобках — очки минус линия.','Team total; value in brackets is points minus line.'],Q1:['Очки Q1: Team / Opp / Total; итог, среднее, минимум и максимум.','Q1 points: Team / Opp / Total; mean, min and max.'],Q2:['Очки Q2: Team / Opp / Total; итог, среднее, минимум и максимум.','Q2 points: Team / Opp / Total; mean, min and max.'],H1:['Q1 + Q2: Team / Opp / Total.','Q1 + Q2: Team / Opp / Total.'],Q3:['Очки Q3: Team / Opp / Total; итог, среднее, минимум и максимум.','Q3 points: Team / Opp / Total; mean, min and max.'],Q4:['Очки Q4: Team / Opp / Total; итог, среднее, минимум и максимум.','Q4 points: Team / Opp / Total; mean, min and max.'],H2:['Q3 + Q4: Team / Opp / Total.','Q3 + Q4: Team / Opp / Total.']};
function TipHead({label,description}:{label:string;description?:[string,string]}){const {t}=useLocale();const tip=description||colTips[label];return <th title={tip?t(...tip):label}>{label}</th>}
function formatQuoteDelta(g:HistoryGame,kind:string,q:MarketQuote|null){
 if(!q)return <span className="mc-market-dash">—</span>;const line=q.line;const title=q.quote_at?`${tDate(q.quote_at)}`:q.pre_game_verified===false?'Quote time unavailable':'';
 if(kind==='ml')return <span title={title}>{value(q.odds,2)}</span>;
 if(line==null)return <span className="mc-market-dash">—</span>;
 const actual=kind==='spread'?historyValue(g,'margin'):kind==='it'?g.points:historyValue(g,'total');if(actual==null)return <span title={title}>{value(line)}</span>;
 const delta=kind==='spread'?actual+line:actual-line;return <span title={title}>{kind==='spread'?signed(line):value(line)} <b className={`mc-delta ${delta>0?'positive':delta<0?'negative':'zero'}`}>({signed(delta)})</b></span>;
}
function tDate(stamp:string){return new Date(stamp).toLocaleString();}
function RecentTable({games,league,perspective}:{games:HistoryGame[];league:string;perspective?:string}){
 const {t}=useLocale();
 const nba=league==='nba';const paceLabel=nba?'Pace48':'Pace40';
 const labels=['Date','Side','Opponent','Score','Win','12',paceLabel,'Off/Def s','Spread','IT','Total','Q1','Q2','H1','Q3','Q4','H2','2PM/A','3PM/A','REB','AST','TOV','Fouls'];
 const tips=labels.map(label=><TipHead key={label} label={label} description={label===paceLabel?[nba?'Общий темп на 48 минут: (OFF poss + DEF poss) / 2 × 2880 / игровые секунды. Не атакующий Pace_Per48.':'Общий темп на 40 минут по сохранённым PBP-владениям.',nba?'Shared pace per 48 minutes: (OFF poss + DEF poss) / 2 × 2880 / court seconds. Not offensive Pace_Per48.':'Shared pace per 40 minutes from saved PBP counts.']:label==='Score'&&perspective?[`Счёт со стороны ${perspective}: команда : соперник.`,`Score from ${perspective}'s perspective: team : opponent.`]:undefined}/>);
 const quarter=(g:HistoryGame,keys:string[])=>{const p=periodPairs(g,keys);if(!p)return '—';const res=p.team>p.opp?'W':p.team<p.opp?'L':'P';return <span>{p.team}-{p.opp} <b className={`mc-outcome ${res.toLowerCase()}`}>{res}</b></span>};
 return <div className="mc-table-scroll"><table className="mc-history-table">{perspective&&<caption>{t(`Счёт, W/L, четверти и статистика: ${perspective} → соперник. Side — площадка ${perspective}.`,`Score, W/L, periods and statistics: ${perspective} → opponent. Side is ${perspective}’s venue.`)}</caption>}<thead><tr>{tips}</tr></thead><tbody>{games.map((g,index)=>{
  const qs=g.markets||[];const ownSide=g.side==='home'?'HOME':'AWAY';const ml=marketQuote(qs,'moneyline',ownSide);const spread=marketQuote(qs,'handicap',ownSide);const it=marketQuote(qs,g.side==='home'?'team_total_home':'team_total_away','OVER')||marketQuote(qs,g.side==='home'?'team_total_home':'team_total_away','UNDER');const total=marketQuote(qs,'total','OVER')||marketQuote(qs,'total','UNDER');const pbp=g.pbp_metrics;const keys=[['1'],['2'],['1','2'],['3'],['4'],['3','4']];
  const pbpSource=[pbp?.validation_status&&`PBP ${pbp.validation_status}`,pbp?.source_basis&&`Pace basis ${nba?'SHARED_EXACT_PBP_PER48':pbp.source_basis}`,pbp?.possession_time_source&&`Possession-time source ${pbp.possession_time_source}`,g.reason_codes.join(', ')].filter(Boolean).join(' · ');
  return <Fragment key={`${g.league_id}:${g.league}:${g.season}:${g.game_id}`}>
   {(index===0||games[index-1].season!==g.season)&&<tr className="mc-season-row"><th colSpan={23}>{t('Сезон','Season')} {g.season}</th></tr>}
   <tr title={[pbpSource,g.home_team&&`${g.home_team} ${value(g.home_score,0)}:${value(g.away_score,0)} ${g.away_team} (Home : Away)`].filter(Boolean).join(" · ")}><td className="mc-date-cell"><Link href={`/games/${league}/${g.season}/${g.game_id}`}>{dateOnly(g.game_date)}</Link></td><td>{g.side==='home'?'Home':'Away'}</td><td className="mc-opponent-cell">{g.opponent}</td><td>{value(g.points,0)}:{value(g.opp_points,0)}</td><td><b className={`mc-outcome ${(g.result||'').toLowerCase()}`}>{g.result==='W'?'W':g.result==='L'?'L':'P'}</b></td><td>{formatQuoteDelta(g,'ml',ml)}</td><td title={`${pbpSource} · ${paceLabel} · ${g.metric_quality?.pace||g.quality} · N=${(nba?g.pace48:pbp?.pace)==null?0:1}`}>{value(nba?g.pace48:pbp?.pace)}</td><td title={pbp?.possession_time_quality?JSON.stringify(pbp.possession_time_quality):pbp?.possession_time_source||''}>{value(pbp?.avg_off_poss_sec)} / {value(pbp?.avg_def_poss_sec)}</td><td>{formatQuoteDelta(g,'spread',spread)}</td><td>{formatQuoteDelta(g,'it',it)}</td><td>{formatQuoteDelta(g,'total',total)}</td>{keys.map((period,index)=><td key={index} className="mc-period-cell">{quarter(g,period)}</td>)}<td>{paired(g.counts.two_pm,g.counts.two_pa)}</td><td>{paired(g.counts.three_pm,g.counts.three_pa)}</td><td>{paired(g.counts.reb,g.opponent_counts?.reb)}</td><td>{paired(g.counts.ast,g.opponent_counts?.ast)}</td><td>{paired(g.counts.tov,g.opponent_counts?.tov)}</td><td>{paired(g.counts.fouls,g.opponent_counts?.fouls)}</td></tr></Fragment>;
 })}</tbody></table></div>;
}

function HistoryList({initial,base,league,side,venue,h2h=false,hasMore=true,perspective}:{initial:HistoryGame[];base:string;league:string;perspective?:string;side:'home'|'away';venue:Venue;h2h?:boolean;hasMore?:boolean}){
 const {t}=useLocale();const [rows,setRows]=useState(initial);const [offset,setOffset]=useState<number|null>(hasMore?initial.length:null);const [loading,setLoading]=useState(false);const [error,setError]=useState('');const [showSaved,setShowSaved]=useState(false);
 const more=async()=>{if(offset===null||loading)return;setLoading(true);setError('');try{
  const query=new URLSearchParams({history_only:'true',team_side:side,venue,h2h:String(h2h),history_offset:String(offset),history_limit:'10'});
  const block=await readJson(`${base}/team-form?${query}`) as CenterBlock<HistoryPage>;
  setRows(current=>[...new Map([...current,...block.data.items].map(g=>[`${g.league_id}:${g.season}:${g.game_id}`,g])).values()]);setOffset(block.data.next_offset);
 }catch(e){setError(e instanceof Error?e.message:String(e))}finally{setLoading(false)}};
 return <><RecentTable games={rows} league={league} perspective={perspective}/>{!rows.length&&<div className="mc-empty-h2h">{h2h?t('Предыдущих очных матчей в доступной истории нет.','No prior head-to-head games are available.'):t('В текущем сезоне нет завершённых игр до этого матча.','No completed games in the current season before this match.')}</div>}{offset!==null&&<button className="mc-history-more" type="button" disabled={loading} onClick={more}>{loading?t('Загрузка…','Loading…'):t('Показать ещё 10 · включая предыдущие сезоны','Show 10 more · including previous seasons')}</button>}{error&&<p role="alert">HTTP {error}</p>}{rows.some(g=>g.saved_metrics)&&<details className="mc-source-details" onToggle={e=>setShowSaved(e.currentTarget.open)}><summary>{t('Все сохранённые расчётные метрики этих игр','All saved computed metrics for these games')}</summary>{showSaved&&rows.map(g=><div key={`${g.season}:${g.game_id}`}><h4>{g.season} · {dateOnly(g.game_date)} · {g.opponent}</h4><div className="mc-table-scroll"><table className="mc-calculations-table"><thead><tr><th>{t('Метрика','Metric')}</th><th>{t('Значение','Value')}</th><th>{t('Качество источника','Source quality')}</th><th>{t('Источник','Source')}</th></tr></thead><tbody>{Object.entries(g.saved_metrics||{}).flatMap(([source,metrics])=>Object.entries(metrics).map(([name,val])=>{const quality=g.saved_metric_quality?.[name]??g.saved_metric_quality?.[`PBP.${name}`];return <tr key={`${source}:${name}`}><th>{name}</th><td>{val==null?'—':String(val)}</td><td>{quality==null?'—':typeof quality==='string'?quality:JSON.stringify(quality)}</td><td>{source}</td></tr>}))}</tbody></table></div></div>)}</details>}</>;
}

function TeamFormPanel({team,side,venue,onVenueChange,league,season,profileRead,base,ratingWindow='season',onRatingWindowChange}:{team:TeamFormData['teams']['home'];side:'home'|'away';venue:Venue;onVenueChange:(v:Venue)=>void;league:string;season:string;profileRead?:ReadState<CenterBlock<PrematchData>>;base:string;ratingWindow?:'season'|'last5'|'last10';onRatingWindowChange?:(window:'season'|'last5'|'last10')=>void}){
 const {t}=useLocale();const all=team.history||team.recent_games||[];const seasonRows=all.filter(g=>g.season===season);const games=seasonRows.filter(g=>venue==='all'||g.side===venue);const recentGames=seasonRows.filter(g=>venue==='all'||g.side===venue);const split=team.splits?.[venue]?.season||team.splits?.all?.season;const v2=profileRead?.data?.data.teams[side];const overview=profileRead?(v2?.overview||{}):(split?.overview||{});const rates=profileRead?(v2?.paired_rates||{}):(split?.paired_rates||{});
 const paceKey=league==='nba'?'pace48_shared':'pace40_shared';const paceLabel=league==='nba'?'Pace48':'Pace40';
 const kpis:[string,string,string][]=[['GP',value(overview.gp,0),`N=${value(overview.games_used,0)}`],['ORtg',value(overview.ortg),rates.ortg?.quality||'—'],['DRtg',value(overview.drtg),rates.drtg?.quality||'—'],['Net',value(overview.net_rtg),rates.net_rtg?.quality||'—'],[paceLabel,value(overview[paceKey]),rates[paceKey]?.quality||'—'],['PPG',value(overview.pts),''],['Opp PPG',value(overview.opp_pts),''],['2PT%',pctValue(typeof overview.two_p_pct==='number'?overview.two_p_pct:null),''],['3PT%',pctValue(typeof overview.three_p_pct==='number'?overview.three_p_pct:null),'']];
 const context=v2?.profile_context;
 const samples=[['ortg','ORtg'],['drtg','DRtg'],['net_rtg','Net'],[paceKey,paceLabel]].map(([key,label])=>`${label}: N=${rates[key]?.games_used??rates[key]?.game_ids?.length??0} · ${rates[key]?.quality||'D'}`);
 const headers=['Window','PF','PA','Total','PF SD','PA SD','Total SD','Margin','Win%','2PM/A','3PM/A','Opp 2PM/A','Opp 3PM/A','OREB','DREB','REB','Opp OREB','Opp DREB','Opp REB','AST','TOV','Fouls'];
 const avg=(get:(g:HistoryGame)=>number|null|undefined,rows:HistoryGame[])=>mean(rows.map(get));
 const counts=(rows:HistoryGame[],field:keyof HistoryGame['counts'],opp=false)=>avg(g=>(opp?g.opponent_counts:g.counts)?.[field],rows);
 const summaryRow=(label:string,rows:HistoryGame[])=>{
  const pf=rows.map(g=>g.points),pa=rows.map(g=>g.opp_points),tot=rows.map(g=>g.points==null||g.opp_points==null?null:g.points+g.opp_points),margin=rows.map(g=>g.points==null||g.opp_points==null?null:g.points-g.opp_points);
  const pctWon=rows.length?rows.filter(g=>g.result==='W').length/rows.length*100:null;const pair=(made:keyof HistoryGame['counts'],attempt:keyof HistoryGame['counts'],opp=false)=>`${value(counts(rows,made,opp))}/${value(counts(rows,attempt,opp))}`;
  const vals=[label,value(mean(pf)),value(mean(pa)),value(mean(tot)),value(sd(pf)),value(sd(pa)),value(sd(tot)),value(mean(margin)),pctWon==null?'—':`${value(pctWon)}%`,pair('two_pm','two_pa'),pair('three_pm','three_pa'),pair('two_pm','two_pa',true),pair('three_pm','three_pa',true),value(counts(rows,'oreb')),value(counts(rows,'dreb')),value(counts(rows,'reb')),value(counts(rows,'oreb',true)),value(counts(rows,'dreb',true)),value(counts(rows,'reb',true)),value(counts(rows,'ast')),value(counts(rows,'tov')),value(counts(rows,'fouls'))];
  return <tr key={label} title={`${t('Игры в выборке','Games in sample')}: ${rows.length} · ${[...new Set(rows.map(g=>g.season))].join(', ')}`}>{vals.map((v,i)=><td key={i}>{v}</td>)}</tr>;
 };
 const windows=windowsFor(games);const periods:[string,string[]][]=[['Q1',['1']],['Q2',['2']],['H1',['1','2']],['Q3',['3']],['Q4',['4']],['H2',['3','4']]];
 const quarterData=(rows:HistoryGame[],label:string,keys:string[])=>{const summary=periodSummary(rows,keys);return <td className="mc-period-summary" key={label}><div className="mc-period-grid"><div className="mc-period-head"><span></span><b>Avg</b><b>Min</b><b>Max</b></div>{summary.stats.map(([name,values])=><div className={`mc-period-stat ${name==='Total'?'total':''}`} key={name}><b className="mc-period-label">{name}</b><strong>{value(mean(values))}</strong><span>{values.length?value(Math.min(...values),0):'—'}</span><span>{values.length?value(Math.max(...values),0):'—'}</span></div>)}</div><span className="mc-period-sample" title={t('Полная выборка по периоду','Complete sample for this period')}>N={summary.n}</span></td>};
 const history=games.slice(0,10);const statusSource=t('Статистика: сохранённые матчевые данные; Pace и время владений: PBP.','Statistics: saved game data; Pace and possession times: PBP.');
 return <article className="mc-team-card" data-testid={`team-form-${side}`}>
  <div className="mc-team-heading"><h3>{team.team_name}</h3><span>{side==='home'?'HOME':'AWAY'}</span></div>
  <div className="mc-venue"><span>{t('Площадка','Venue')}</span><div role="group" aria-label={`${t('Площадка','Venue')}: ${team.team_name}`} className="mc-split-tabs">{(['all','home','away'] as Venue[]).map(v=><button type="button" key={v} aria-pressed={venue===v} className={venue===v?'active':''} onClick={()=>onVenueChange(v)}>{v==='all'?t('Общая','Overall').toUpperCase():v.toUpperCase()}</button>)}</div></div>
  {league==='nba'&&onRatingWindowChange&&<div className="mc-venue"><span>NBA Official</span><div role="group" aria-label={`${t('Окно рейтингов','Rating window')}: ${team.team_name}`} className="mc-split-tabs">{(['season','last5','last10'] as const).map(w=><button type="button" key={w} aria-pressed={ratingWindow===w} className={ratingWindow===w?'active':''} onClick={()=>onRatingWindowChange(w)}>{w==='season'?'Season':w==='last5'?'L5':'L10'}</button>)}</div></div>}
  {profileRead&&!profileRead.data&&!profileRead.error&&<p className="small" role="status">{t('Загрузка Profile V2 AS-OF…','Loading Profile V2 AS-OF…')}</p>}
  {profileRead?.error&&<p className="small" role="alert">{t('Не удалось загрузить профиль','Profile could not be loaded')}: HTTP {profileRead.error}</p>}
  {context&&<p className="small" data-testid={`profile-source-${side}`}>{context.ratings_source==='NBA_OFFICIAL'?'NBA Official · Profile V2':v2?.source==='PROFILE_V2_SNAPSHOT'?'Profile V2':'AS-OF'} · {t('Регулярный сезон источника','Source regular season')} {context.source_seasons.join(', ')}{context.fallback?` · ${t('Предыдущий сезон; сезон матча','Prior season; target season')} ${context.target_season}`:''}</p>}
  <div className="mc-table-scroll"><table className="mc-kpi-table"><thead><tr>{kpis.map(([label,,tip])=><th key={label} title={`${label} · ${tip}`}>{label}</th>)}</tr></thead><tbody><tr>{kpis.map(([label,val,tip])=><td key={label} title={tip?`${label} · ${tip}`:label}>{val}</td>)}</tr></tbody></table></div>
  {(context||Object.keys(rates).length>0)&&<p className="small" title={JSON.stringify(rates)}>{samples.join(' · ')}</p>}
  {league==='nba'&&<p className="small" data-testid={`pace-basis-${side}`}>{t('NBA Official · Pace48: (OFF poss + DEF poss) / 2 × 2880 / игровые секунды. Рейтинги — из выбранного AS-OF окна; Recent Games и отрезки — PBP.','NBA Official · Pace48: (OFF poss + DEF poss) / 2 × 2880 / court seconds. Ratings use the selected AS-OF window; Recent Games and segments use PBP.')}</p>}
  {context&&<><p className="small">{t('Форма ниже: только регулярный сезон','Form below: regular season only')} {season}</p></>}
  <div className="mc-table-scroll"><table className="mc-window-table"><thead><tr>{headers.map(label=><TipHead key={label} label={label}/>)}</tr></thead><tbody>{windows.map(([label,rows])=>summaryRow(label,rows))}</tbody></table></div>
  <details className="mc-disclosure" open><summary>{t('Средние по четвертям и половинам','Quarter & half averages')}</summary><div className="mc-table-scroll mc-period-scroll"><table className="mc-period-table"><thead><tr>{['Window',...periods.map(x=>x[0])].map(label=><TipHead key={label} label={label}/>)}</tr></thead><tbody>{windows.map(([label,rows])=><tr key={label}><th scope="row" title={`${rows.length} games`}>{label}</th>{periods.map(([period,keys])=>quarterData(rows,period,keys))}</tr>)}</tbody></table></div></details>
  <details className="mc-disclosure mc-recent" open><summary>{t('Последние игры','Recent Games')}</summary><HistoryList key={`${base}:${side}:${venue}`} initial={history} base={base} league={league} side={side} venue={venue}/></details>
  <p className="mc-source-note" title={statusSource}>{t('AS-OF: целевая игра и будущие матчи исключены','AS-OF: target and future games excluded')} · {team.seasons?.join(', ')||'—'}</p>
 </article>;
}

export function TeamFormSection({read,league,venues,onVenueChange,onState,homeProfile,awayProfile,ratingWindows,onRatingWindowChange}:{read:ReadState<CenterBlock<TeamFormData>>;league:string;venues:Record<'home'|'away',Venue>;onVenueChange:(side:'home'|'away',v:Venue)=>void;onState?:(s:string)=>void;homeProfile?:ReadState<CenterBlock<PrematchData>>;awayProfile?:ReadState<CenterBlock<PrematchData>>;ratingWindows?:Record<'home'|'away','season'|'last5'|'last10'>;onRatingWindowChange?:(side:'home'|'away',window:'season'|'last5'|'last10')=>void}){
 const {t}=useLocale();useEffect(()=>{onState?.(read.error?'HTTP '+read.error:read.data?.status||'LOADING')},[read.error,read.data,onState]);
 const scopeSeasons=read.data?.data.history_scope?.seasons||[];const season=read.data?.identity.season||'';const base=`/api/v2/games/${league}/${season}/${read.data?.identity.game_id||''}`;
 return <section className="panel section mc-team-form" data-testid="team-form"><Load read={read}>{block=>!block.available?<div className="empty"><SourceReason reason={block.reason}/></div>:<>
  <div className="mc-team-list">{(['home','away'] as const).map(side=>{const team=block.data.teams[side];return team?<TeamFormPanel key={side} team={team} ratingWindow={ratingWindows?.[side]} onRatingWindowChange={onRatingWindowChange?w=>onRatingWindowChange(side,w):undefined} side={side} base={base} venue={venues[side]} onVenueChange={v=>onVenueChange(side,v)} league={league} season={season} profileRead={side==='home'?homeProfile:awayProfile}/>:null})}</div>
  <section className="mc-h2h" data-testid="h2h"><div className="mc-subhead"><h3>{t('Очные встречи','H2H Games')} · {block.data.teams.home?.team_name} — {block.data.teams.away?.team_name}</h3><span>{block.data.h2h?.games_available??0}</span></div><p className="small">{t('Все сезоны этой лиги до начала матча. Для NBA — только регулярный сезон.','All seasons of this league before tip-off. NBA: regular season only.')}</p><HistoryList key={base+':h2h'} initial={(block.data.h2h_games||[]).map(g=>'counts' in g?g:{...g,side:g.home_team===block.data.teams.home?.team_name?'home':'away',opponent:g.home_team===block.data.teams.home?.team_name?g.away_team:g.home_team,points:g.home_team===block.data.teams.home?.team_name?g.home_score:g.away_score,opp_points:g.home_team===block.data.teams.home?.team_name?g.away_score:g.home_score,result:g.result_for_target_home,counts:{},opponent_counts:{},quarters:{},opponent_quarters:{},reason_codes:[],quality:'D',basis:'OFFICIAL_BX',ortg:null,drtg:null,pace40:null,off_possessions:null,def_possessions:null,seconds:null})} base={base} league={league} side="home" venue="all" h2h perspective={block.data.teams.home?.team_name} hasMore={block.data.h2h?.truncated??false}/></section>
  <details className="mc-source-details"><summary>{t('Источники и правила отображения','Sources and display rules')}</summary><p>{t('Верхние рейтинги показывают совместимый Profile V2 либо AS-OF по сохранённым матчевым данным выбранной площадки. Целевая игра и будущие матчи исключены.','Top ratings use a compatible Profile V2 or AS-OF aggregates of saved games for the selected venue. The target game and future games are excluded.')}</p><p>{t('Окна Season / Last N считают матчи выбранного сезона. Recent Games и H2H могут включать предыдущие сезоны этой лиги.','Season / Last N windows use games from the selected season. Recent Games and H2H can include prior seasons in this league.')}</p><p>{league==='nba'?t('NBA: верхние ORtg, DRtg, Net и Pace48 — отдельные официальные Season/L5/L10 из Profile V2. Только регулярный сезон до матча; пропуски остаются пустыми. Recent Games, четверти, половины и отрезки сохраняют PBP-источник.','NBA: top ORtg, DRtg, Net and Pace48 use separate official Season/L5/L10 in Profile V2. Only regular-season games before kickoff; missing data stays empty. Recent Games, quarters, halves and segments keep their PBP source.'):t('Pace и число владений берутся из euro_basket_games.dual_metrics_v3.pbp. Среднее время владения — из сохранённых точных lineup stint сумм секунд и владений, если его нет в PBP JSON. Броски, подборы, передачи, потери и фолы — из матчевых строк.','Pace and possession counts come from euro_basket_games.dual_metrics_v3.pbp. Average possession time comes from saved exact lineup-stint sums of seconds and possessions when absent from the PBP JSON. Shooting, rebounds, assists, turnovers and fouls come from saved game rows.')}</p><p>{t('Линии в прошедших матчах показываются только при подтверждённой идентичности. Если время котировки не сохранено, это указано в подсказке.','Historical lines appear only when match identity is verified. Missing quote time is stated in the tooltip.')}</p></details>
  <p className="mc-source-note">{t('Сезон формы','Form season')}: {season||'—'} · {block.source||'euro_basket_games'}</p>
 </>}</Load></section>;
}

function PlayerRate({n,rate}:{n:number|null|undefined;rate?:CenterRate}){
 return <span title={JSON.stringify(rate)}>{value(n)}</span>;
}

export function calculateM2Scenario(seed:M2ScenarioSeed,excluded:string[]=[]){
 type Team={ortg:number;drtg:number;net:number;pace:number;pace40:number;minutes:number;by_player:Record<string,number>};
 const failed=(reason:string)=>({available:false,reason,teams:{} as Record<string,Team>,forecast:null as Record<string,number>|null});
 if(!seed.available||!seed.calibration)return failed(seed.reason||'SAVED_M2_INPUTS_MISSING');
 const teams:Record<string,Team>={};
 for(const side of ['home','away']){
  const source=seed.teams[side];if(!source)return failed('SAVED_M2_INPUTS_MISSING');
  const players=source.players.filter(p=>!excluded.includes(p.player_id));
  if(players.length<5)return failed('FEWER_THAN_FIVE_PLAYERS');
  const target=5*source.regulation;let minutes:number[];
  if(players.length===source.players.length)minutes=players.map(p=>p.base_minutes);
  else{
   const allocate=(lambda:number)=>players.map(p=>Math.min(source.regulation,Math.max(0,p.prior+lambda/p.precision)));
   const bound=Math.max(...players.map(p=>p.precision))*source.regulation*2;
   let low=-bound,high=bound;
   for(let n=0;n<120;n++){const mid=(low+high)/2;if(allocate(mid).reduce((a,b)=>a+b,0)<target)low=mid;else high=mid}
   minutes=allocate((low+high)/2);
  }
  const total=minutes.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(total)||Math.abs(total-target)>1e-6)return failed('MINUTES_CONSERVATION_FAILED');
  const weighted=(key:'ortg'|'drtg'|'pace40')=>players.reduce((sum,p,index)=>sum+p[key]*minutes[index],0)/total;
  const ortg=weighted('ortg'),drtg=weighted('drtg'),pace40=weighted('pace40');
  teams[side]={ortg,drtg,net:ortg-drtg,pace40,pace:pace40*source.regulation/40,minutes:total,by_player:Object.fromEntries(players.map((p,index)=>[p.player_id,minutes[index]]))};
 }
 const c=seed.calibration;
 const pace40=Math.max(c.pace_min,Math.min(c.pace_max,teams.home.pace40*c.pace_home_w+teams.away.pace40*c.pace_away_w));
 const possessions=pace40*seed.teams.home.regulation/40;
 const home=(teams.home.ortg+teams.away.drtg-c.baseline)*possessions/100+c.hca+c.home_adj;
 const away=(teams.away.ortg+teams.home.drtg-c.baseline)*possessions/100+c.away_adj;
 const forecast={home_pts:home,away_pts:away,total:home+away,spread:home-away,pace:pace40};
 if(Object.values(forecast).some(v=>!Number.isFinite(v)))return failed('M2_NUMERIC_INPUTS_MISSING');
 return {available:true,reason:null,teams,forecast};
}

export function calculateLineupHistory(history:LineupHistory|undefined,excluded:string[]=[]){
 const rows=(history?.stints||[]).filter(r=>!r.players.some(id=>excluded.includes(id)));
 type Count='seconds'|'points_for'|'points_against'|'off_possessions'|'def_possessions';
 // All values refer to the same selected stints. Unknown counts stay unknown.
 const sum=(key:Count)=>rows.length&&rows.every(r=>r[key]!=null)?rows.reduce((n,r)=>n+r[key]!,0):null;
 const seconds=sum('seconds'),pf=sum('points_for'),pa=sum('points_against'),off=sum('off_possessions'),def=sum('def_possessions');
 const ortg=pf!=null&&off!=null&&off>0?100*pf/off:null;
 const drtg=pa!=null&&def!=null&&def>0?100*pa/def:null;
 const pace=seconds!=null&&seconds>0&&off!=null&&def!=null?(off+def)/2*60*(history?.regulation||40)/seconds:null;
 return {seconds,points_for:pf,points_against:pa,off_possessions:off,def_possessions:def,ortg,drtg,
  net:ortg!=null&&drtg!=null?ortg-drtg:null,pace,stints:rows.length,games:new Set(rows.map(r=>r.game_id)).size,
  game_ids:[...new Set(rows.map(r=>r.game_id))],partial:Boolean(history?.excluded_games.length)||rows.some(r=>r.seconds==null||r.points_for==null||r.points_against==null||r.off_possessions==null||r.def_possessions==null)};
}

// Equal-possession rating equivalent, not observed points per minute or an M2 prediction.
export function lineupPointsEquivalent(r:ReturnType<typeof calculateLineupHistory>){
 const validPace=r.pace!=null&&Number.isFinite(r.pace)&&r.pace>0;
 const convert=(rate:number|null)=>validPace&&rate!=null&&Number.isFinite(rate)?rate*r.pace!/100:null;
 return {for:convert(r.ortg),against:convert(r.drtg)};
}

function PlayersM2({seed,excluded}:{seed?:M2ScenarioSeed;excluded:string[]}){
 const {t}=useLocale();const baseline=seed?calculateM2Scenario(seed):null;
 const parity=Boolean(baseline?.available&&baseline.forecast&&seed&&Object.entries(baseline.forecast).every(([k,v])=>seed.baseline[k]!=null&&Math.abs(v-seed.baseline[k]!)<=.055)&&(['home','away'] as const).every(side=>Math.abs(baseline.teams[side].ortg-seed.baseline[side+'_off']!)<=.055&&Math.abs(baseline.teams[side].drtg-seed.baseline[side+'_def']!)<=.055));
 const result=seed&&parity?calculateM2Scenario(seed,excluded):null;
 return <details className="panel mc-player-scenario mc-source-details" data-testid="player-m2-scenario"><summary>{t('Отдельный прогноз · M2 · перераспределение минут','Separate forecast · M2 · redistributed minutes')}</summary>
  <p className="small">{t('Это модельный сценарий, а не результат исторических отрезков выше. Рейтинги ON и роли оставшихся игроков фиксированы; минуты перераспределяются. Учитываются только игроки сохранённой ротации M2. Обновление заявки не запускает полный ALL1.','This is a model scenario, separate from the historical stints above. Remaining player ON rates and roles stay fixed; minutes are redistributed. Only players in the saved M2 rotation are used. A roster refresh does not run full ALL1.')}</p>
  {!seed?.available||!parity?<p>{t('Полные сохранённые входы M2 недоступны.','Complete saved M2 inputs are unavailable.')}</p>:!result?.available?<p role="status">{t('Для M2 нужны минимум пять игроков в каждой команде.','M2 needs at least five players per team.')}</p>:<>
   <div className="mc-player-scenario-teams">{(['home','away'] as const).map(side=>{const team=seed.teams[side],r=result.teams[side];return <div key={side} data-testid={`m2-roster-${side}`}><h4>{team.team_name}</h4><div className="mc-player-scenario-metrics">{[['ORtg',r.ortg],['DRtg',r.drtg],['Net',r.net],[team.regulation===48?'Pace48':'Pace40',r.pace]].map(([label,n])=><div key={label}><small>{label}</small><b>{value(n)}</b></div>)}</div><p className="small">{t('Прогноз минут','Projected minutes')}: {value(r.minutes,0)} / {team.regulation*5}</p></div>})}</div>
   <div className="mc-player-scenario-score" data-testid="m2-scenario-forecast">{[[seed.teams.home.team_name,result.forecast?.home_pts],[seed.teams.away.team_name,result.forecast?.away_pts],[t('Тотал','Total'),result.forecast?.total],[t('Разница · хозяева','Home margin'),result.forecast?.spread]].map(([label,n])=><span key={label}><small>{label}</small><b>{value(n)}</b></span>)}</div>
   <p className="small">{t('Сохранённый расчёт','Saved calculation')}: {date(seed.generated_at)}</p>
  </>}
 </details>;
}

function HistoricalRoster({team,excluded}:{team:PlayersData['teams'][string];excluded:string[]}){
 const {t}=useLocale();const h=team.lineup_history,r=calculateLineupHistory(h,excluded),baseline=calculateLineupHistory(h);
 const points=lineupPointsEquivalent(r),basePoints=lineupPointsEquivalent(baseline);
 const comparison=(current:number|null,base:number|null)=>current!=null&&base!=null&&excluded.length?`${value(base)} → ${value(current)} (${current-base>=0?'+':''}${value(current-base)})`:null;
 const names=team.players.filter(p=>excluded.includes(p.player_id)).map(p=>p.player_name);
 return <div className="mc-roster-history" data-testid="roster-history">
  <div className="panel-head"><h4>{t('Как команда играла при этих условиях','How the team played under these conditions')}</h4><span className="tag">{h?.season||'—'} · {h?.window==='season'?'Season':h?.window==='last5'?'L5':'L10'} · {h?.side==='all'?'Overall':h?.side==='home'?'Home':'Away'}</span></div>
  <p className="small">{names.length?`${t('Без','Without')} ${names.join(', ')}`:t('Все сыгранные пятёрки','All played lineups')}. {t('История до матча; это не прогноз. ON разрешает участие, OFF исключает игрока из каждого выбранного отрезка.','History before this game; this is not a forecast. ON allows participation; OFF excludes a player from every selected stint.')}</p>
  {!r.stints?<p role="status">{h?.stints.length?t('При этих условиях сыгранных отрезков нет.','No played stints match these conditions.'):t('В выбранной истории нет доступных отрезков пятёрок.','No lineup stints are available in the selected history.')}</p>:<>
   <div className="mc-roster-history-metrics">{[['ORtg',r.ortg,baseline.ortg],['DRtg',r.drtg,baseline.drtg],['Net',r.net,baseline.net],[h?.regulation===48?'Pace48':'Pace40',r.pace,baseline.pace],['PF / PA',`${value(r.points_for,0)} / ${value(r.points_against,0)}`],['OFF / DEF poss',`${value(r.off_possessions,0)} / ${value(r.def_possessions,0)}`]].map(([label,n,base])=><div key={String(label)}><small>{label}</small><b>{typeof n==='string'?n:value(n)}</b>{typeof n==='number'&&typeof base==='number'&&excluded.length>0&&<small className="mc-roster-change" title={t('Вся история → выбранные отрезки; разница не является причинным эффектом игрока','All history → selected stints; the difference is not a causal player effect')}>{comparison(n,base)}</small>}</div>)}</div>
   <div className="mc-roster-points" data-testid="roster-points-equivalent">
    <div><strong>{t('Рейтинги → очки','Ratings → points')}</strong><small>{t('На','Per')} {h?.regulation||40} {t('мин при темпе выборки','min at the sample pace')} · {value(r.pace)} {t('влад.','poss.')}</small></div>
    <div><small>{t('Набрано · эквивалент','Scored · equivalent')}</small><b>{value(points.for)}</b>{excluded.length>0&&<small>{comparison(points.for,basePoints.for)}</small>}</div>
    <div><small>{t('Пропущено · эквивалент','Allowed · equivalent')}</small><b>{value(points.against)}</b>{excluded.length>0&&<small>{comparison(points.against,basePoints.against)}</small>}</div>
    <details><summary>{t('Как считается','How it works')}</summary><p>{t('Очки = рейтинг × Pace / 100. Для атаки и защиты используется одинаковое число владений: среднее OFF и DEF, приведённое к длительности матча. Это пересчёт исторических рейтингов, а не прогноз счёта и не фактические очки за 48/40 минут. Исходная и выбранная выборки используют свой темп.','Points = rating × Pace / 100. Offense and defense use the same possession count: the mean of OFF and DEF, normalized to game duration. This converts historical ratings; it is not a score prediction or observed points per 48/40 minutes. Baseline and selected samples each use their own pace.')}</p></details>
   </div>
   <p className="mc-roster-sample" data-testid="roster-history-sample">{t('Матчи','Games')}: {r.games} · {t('Отрезки','Stints')}: {r.stints} · {t('Время','Time')}: {r.seconds==null?'—':`${Math.floor(r.seconds/60)}:${String(r.seconds%60).padStart(2,'0')}`} · {t('Владения OFF / DEF','OFF / DEF possessions')}: {value(r.off_possessions,0)} / {value(r.def_possessions,0)}</p>
   {(r.games<5||(r.off_possessions??0)<100||(r.def_possessions??0)<100)&&<p className="small">{t('Малая выборка: описывает только эти отрезки и не переносится на полный будущий матч.','Small sample: these results describe only these stints, not a full future game.')}</p>}
  </>}
  <details className="mc-source-details"><summary>{t('Выборка и источник','Sample and source')}</summary><p>{h?.basis||'NO_LINEUP_HISTORY'} · {t('Матчи команды в выбранном окне','Team games in this window')}: {h?.game_ids.join(', ')||'—'}</p><p>{t('Использованные матчи','Used games')}: {r.game_ids.join(', ')||'—'}</p>{r.partial&&<p>{t('Часть источника отсутствует. NULL остаётся неизвестным.','Some source data is missing. NULL stays unknown.')}</p>}<pre>{JSON.stringify({excluded_games:h?.excluded_games,quality:[...new Set((h?.stints||[]).filter(x=>!x.players.some(id=>excluded.includes(id))).map(x=>JSON.stringify({quality:x.quality,metrics:x.metric_quality,reasons:x.reason_codes})))]},null,2)}</pre></details>
 </div>;
}

function PlayerMatchStatus({player:p}:{player:CenterPlayer}){
 const {t}=useLocale();const m=p.match_roster;
 const raw=(m?.injury_status||m?.availability||p.injury_status||'').toUpperCase();
 const availability=raw.includes('OUT')?'OUT':raw.includes('GTD')||raw.includes('QUESTION')?'GTD':raw.includes('DOUBT')?'DOUBTFUL':raw.includes('PROBAB')?'PROBABLE':raw==='AVAILABLE'?'AVAILABLE':null;
 return <div className="mc-player-status" title={[m?.source,p.injury,m?.injury].filter(Boolean).join(' · ')}>{m?.starter&&<span className="tag green">{m.lineup_type==='confirmed'?t('Старт · RW','Starter · RW'):t('Старт · ожид.','Expected starter')}</span>}{availability&&<span className={`tag ${availability==='OUT'?'red':availability==='AVAILABLE'?'green':'gold'}`}>{availability}</span>}{!m?.starter&&!availability?(m?<span className="tag" title={t('Предварительная ротация; участие не подтверждено','Expected rotation; participation is unconfirmed')}>{t('Ротация','Rotation')}</span>:'—'):null}</div>;
}

const rosterOut=(p:CenterPlayer)=>/\bOUT\b/i.test(p.match_roster?[p.match_roster.availability,p.match_roster.injury_status].filter(Boolean).join(' '):p.injury_status||'');
function PlayersTables({data,window,side,actual}:{data:PlayersData;window:string;side:string;actual:boolean}){
 const {t}=useLocale();const [overrides,setOverrides]=useState<Record<string,boolean>>({});
 const playerRatings=(p:CenterPlayer)=>data.ratings_source==='NBA_OFFICIAL'?p.official_onoff:p.onoff;
 const excludedBySide=Object.fromEntries(Object.entries(data.teams).map(([side,team])=>[side,team.players.filter(p=>overrides[side+':'+p.player_id]===false||(overrides[side+':'+p.player_id]===undefined&&rosterOut(p))).map(p=>p.player_id)]));
 const toggle=(p:CenterPlayer,side:string)=>setOverrides(old=>({...old,[side+':'+p.player_id]:excludedBySide[side].includes(p.player_id)}));
 const control=(p:CenterPlayer,team:string,side:string)=><button type="button" role="switch" aria-checked={!excludedBySide[side].includes(p.player_id)} aria-label={`${team}: ${p.player_name}`} className="mc-roster-switch" title={t('ON: доступен в сценарии. OFF: выбрать только отрезки без игрока.','ON: available in this scenario. OFF: select only stints without this player.')} onClick={()=>toggle(p,side)}><span/>{excludedBySide[side].includes(p.player_id)?'OFF':'ON'}</button>;
 return <>
  {!actual&&<div className="mc-roster-help"><p>{t('Сценарий заявки: переключайте игроков прямо в таблице. Подтверждённый OUT выключен по умолчанию; стартеры стоят первыми.','Roster scenario: switch players directly in the table. An explicit OUT is off by default; starters appear first.')}</p><button className="btn" onClick={()=>setOverrides({})}>{t('Вернуть состав из БД','Reset to database roster')}</button></div>}
  {Object.entries(data.teams).map(([s,team])=>{
   const showActual=actual&&team.game_players.length>0;const excluded=excludedBySide[s];
   const players=team.players.filter(p=>p.gp>0).slice().sort((a,b)=>Number(Boolean(b.match_roster?.starter))-Number(Boolean(a.match_roster?.starter))||((b.stats.minutes??0)-(a.stats.minutes??0)));
   return <div className="panel section" key={s} data-testid={`players-team-${s}`}><div className="panel-head"><h3>{team.team_name}</h3><span className="tag">{showActual?t('Матч','Game Boxscore'):`${window==='season'?'Season':window==='last5'?'L5':'L10'} · ${side==='all'?'Overall':side==='home'?'Home':'Away'}`}</span></div>
    {!showActual&&team.lineup&&<p className="mc-player-lineup">Rotowire · {team.lineup.lineup_type==='confirmed'?t('Старт подтверждён источником','Starters confirmed by source'):t('Ожидаемый состав','Expected lineup')} · OUT {team.lineup.out_count} · GTD {team.lineup.gtd_count} · {t('Обновлено','Updated')} {date(team.lineup.updated_at)}</p>}
    {!showActual&&<HistoricalRoster team={team} excluded={excluded}/>}
    {!showActual&&data.ratings_source==='NBA_OFFICIAL'&&<p className="small">{t('Рейтинги таблицы игроков: NBA Official · только регулярный сезон · та же выборка сыгранных матчей. Верхний блок команды и секунды ON/OFF — сохранённые PBP.','Player table ratings: NBA Official · regular season only · the same played-game sample. The team block above and ON/OFF seconds remain saved PBP.')}</p>}
    {actual&&!team.game_players.length&&<p className="small">{t('Boxscore этого матча не сохранён. Показаны предматчевые показатели.','This game has no saved boxscore. Showing pregame statistics.')}</p>}
    <div className="mc-table-scroll"><table className="per100-match-table mc-player-table"><thead><tr>{['Player',...(!showActual?[t('В заявке','In roster')]:[]),'Status','GP','MIN','PTS','2PM/A','3PM/A','REB','AST','TOV',...(!showActual?['ON s','OFF s','ON ORtg / DRtg','OFF ORtg / DRtg','Net ON / OFF','Δ']:[])].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{showActual?team.game_players.slice().sort((a,b)=>Number(Boolean(b.starter))-Number(Boolean(a.starter))).map(p=><tr key={p.player_id}><td title={`#${p.player_id}`}>{p.player_name}</td><td>{p.starter===true?t('Старт','Starter'):p.starter===false?t('Скамейка','Bench'):'—'}</td><td>1</td><td>{value(p.minutes)}</td><td>{value(p.points)}</td><td>{value(p.two_pm)}/{value(p.two_pa)}</td><td>{value(p.three_pm)}/{value(p.three_pa)}</td><td>{value(p.reb)}</td><td>{value(p.ast)}</td><td>{value(p.tov)}</td></tr>):players.map(p=><tr key={p.player_id} className={excluded.includes(p.player_id)?'mc-roster-excluded':''}><td title={`#${p.player_id}${p.position?' · '+p.position:''}`}>{p.player_name}</td><td>{control(p,team.team_name,s)}</td><td><PlayerMatchStatus player={p}/></td><td>{p.gp}</td><td>{value(p.stats.minutes)}</td><td>{value(p.stats.points)}</td><td>{value(p.stats.two_pm)}/{value(p.stats.two_pa)}</td><td>{value(p.stats.three_pm)}/{value(p.stats.three_pa)}</td><td>{value(p.stats.reb)}</td><td>{value(p.stats.ast)}</td><td>{value(p.stats.tov)}</td><td title={t('Суммарные секунды ON в выбранной предматчевой выборке','Total ON seconds in the selected pregame sample')}>{value(p.onoff?.on.seconds_on,0)}</td><td title={t('Суммарные секунды OFF в выбранной предматчевой выборке','Total OFF seconds in the selected pregame sample')}>{value(p.onoff?.off.seconds_off,0)}</td>{(['on','off'] as const).map(state=><td key={state}><PlayerRate n={playerRatings(p)?.[state].ortg} rate={playerRatings(p)?.[state].paired_rates?.ortg}/> / <PlayerRate n={playerRatings(p)?.[state].drtg} rate={playerRatings(p)?.[state].paired_rates?.drtg}/></td>)}<td><PlayerRate n={playerRatings(p)?.on.net_rtg} rate={playerRatings(p)?.on.paired_rates?.net_rtg}/> / <PlayerRate n={playerRatings(p)?.off.net_rtg} rate={playerRatings(p)?.off.paired_rates?.net_rtg}/></td><td><PlayerRate n={playerRatings(p)?.net_onoff} rate={playerRatings(p)?.net_onoff_sample}/></td></tr>)}</tbody></table></div>
    {!showActual&&!players.length&&<p className="empty">{t('В этой выборке нет сыгранных матчей игроков.','No played player games in this sample.')}</p>}
   </div>;
  })}
  {!actual&&<PlayersM2 seed={data.m2_scenario} excluded={Object.entries(excludedBySide).flatMap(([s,ids])=>ids.filter(id=>data.m2_scenario?.teams[s]?.players.some(p=>p.player_id===id)))}/>}
 </>;
}

export function PlayersSection({base,window,side,finished}:{base:string;window:string;side:string;finished:boolean}){
 const {t}=useLocale();const read=useRead<CenterBlock<PlayersData>>(`${base}/players?window=${window}&side=${side}`,finished?0:30000);const [actual,setActual]=useState(finished);
 return <section className="section mc-players" data-testid="players"><div className="section-head"><h2>{t('Игроки','Players')}</h2>{!finished&&<span className="small">{t('Состав из БД · обновление каждые 30 с','Database roster · refresh every 30 s')}</span>}{finished&&<div className="pillbar"><button aria-pressed={!actual} className={!actual?'active':''} onClick={()=>setActual(false)}>Pregame AS-OF</button><button aria-pressed={actual} className={actual?'active':''} onClick={()=>setActual(true)}>{t('Матч','Game Boxscore')}</button></div>}</div><Load read={read}>{block=>!block.available?<div className="panel"><SourceReason reason={block.reason}/></div>:<PlayersTables key={base+':'+window+':'+side+':'+JSON.stringify(Object.values(block.data.teams).flatMap(team=>team.players.map(p=>[p.player_id,p.match_roster?.starter,p.match_roster?.availability,p.match_roster?.injury_status,p.injury_status])))+':'+block.data.m2_scenario?.fingerprint} data={block.data} window={window} side={side} actual={actual}/>}</Load></section>;
}

export function ResultSection({base,children}:{base:string;children?:ReactNode}){
 const read=useRead<CenterBlock<ResultData>>(`${base}/result`);return <section className="panel section" data-testid="game-overview"><h2>Result</h2>{children}<Load read={read}>{block=>!block.available?<SourceReason reason={block.reason}/>:<><div className="table-scroll"><table className="per100-match-table"><thead><tr><th>Metric</th><th>Home</th><th>Away</th></tr></thead><tbody>{[['points','Points'],['ortg','ORtg'],['drtg','DRtg'],[base.includes('/games/nba/')?'pace48':'pace40',base.includes('/games/nba/')?'Pace48 shared':'Pace40 shared'],['off_possessions','OFF possessions'],['def_possessions','DEF possessions'],['seconds','Game seconds'],['two_pm','2PM'],['two_pa','2PA'],['three_pm','3PM'],['three_pa','3PA'],['ftm','FTM'],['fta','FTA'],['reb','Rebounds'],['ast','Assists'],['tov','Turnovers']].map(([key,label])=><tr key={key}><td>{label}</td>{['home','away'].map(s=>{const g=block.data.teams[s];const field=key in (g||{})?(g as unknown as Record<string,unknown>)[key]:g?.counts[key];return <td key={s}>{value(field)}</td>})}</tr>)}</tbody></table></div><p className="small">{block.data.publication_status||'PUBLICATION_STATUS_NOT_RECORDED'} · {block.source}<br/>{Object.values(block.data.teams).map(g=>`${g.side}: ${g.quality} · ${g.basis} · ${g.reason_codes.join(', ')}`).join(' / ')}</p></>}</Load></section>;
}

export function SignalsSection({base,recommendations=false}:{base:string;recommendations?:boolean}){
 const read=useRead<CenterBlock<SignalData>>(`${base}/${recommendations?'recommendations':'signals'}`);return <section className="panel section"><h2>{recommendations?'Recommendations':'Signals'}</h2><Load read={read}>{block=>!block.available?<SourceReason reason={block.reason}/>:<div className="table-scroll"><table className="per100-match-table"><thead><tr>{['Signal','Market','Side','Line','Odds','Projection','Edge','Source','Status'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{block.data.items.map((r,index)=><tr key={index}><td>{r.signal_no||r.signal_uid}</td><td>{r.market}</td><td>{r.side}</td><td>{value(r.line)}</td><td>{value(r.odds,2)}</td><td>{value(r.projection)}</td><td>{value(r.edge)}</td><td>{r.source} · {r.model_source}</td><td>{r.status}</td></tr>)}</tbody></table></div>}</Load></section>;
}

export function CalculationsSection({read,home,away,base,selectedStage,onStage}:{selectedStage?:string;onStage?:(stage:string)=>void;base?:string;read:ReadState<CenterBlock<ModelsData>>;home:string;away:string}){
 const {t,lang}=useLocale();const [detailsOpen,setDetailsOpen]=useState(false);const details=useRead<CenterBlock<ModelsData>>(detailsOpen&&base?`${base}/models?include_details=true`:null);const [stage,setStage]=useState('CONFIRMED');const variants=read.data?.data.variants||[];
 const selected=variants.find(v=>v.stage===(selectedStage??stage))||variants.find(v=>v.stage==='CONFIRMED')||variants.find(v=>v.stage==='EXPECTED')||variants[0];
 const stageLabel=(v:string)=>v==='EXPECTED'?t('Ожидаемый состав','Expected lineup'):v==='CONFIRMED'?t('Подтверждённый состав','Confirmed lineup'):v==='HISTORICAL'?t('Исторический расчёт','Historical calculation'):t('Сохранённый расчёт','Saved calculation');
 const fields:Array<[keyof SavedModel,string]>=[['home',home],['away',away],['total',t('Тотал','Total')],['spread',t('Разница · хозяева','Home margin')],['pace','Pace'],['home_off','Home ORtg'],['home_def','Home DRtg'],['away_off','Away ORtg'],['away_def','Away DRtg']];
 const modelTable=(models:Record<string,SavedModel|null>,label:string)=><div className="mc-table-scroll" key={label}><table className="mc-calculations-table"><caption>{label}</caption><thead><tr><th>{t('Модель','Model')}</th>{fields.map(([key,name])=><th key={key}>{name}</th>)}</tr></thead><tbody>{Object.entries(models).filter(([key,raw])=>raw&&['m1','m2','m3','m4','consensus'].includes(key)).map(([key,raw])=><tr key={key}><th>{key.toUpperCase()}</th>{fields.map(([field])=><td key={field}>{value(raw?.[field])}</td>)}</tr>)}</tbody></table></div>;
 return <section className="panel section mc-calculations" data-testid="calculations"><h2>{t('Сохранённые расчёты','Saved projections')}</h2><p className="small">{t('Прогнозы из БД. Это расчётные очки, не фактический счёт и не live-прогноз.','Saved database projections. Projected points, not actual scores or live forecasts.')}</p><Load read={read}>{block=>!block.available?<SourceReason reason={block.reason}/>:<>
  <div className="pillbar" role="group" aria-label="Calculation stage">{variants.map(v=><button type="button" key={v.source} className={selected?.source===v.source?'active':''} aria-pressed={selected?.source===v.source} onClick={()=>{setStage(v.stage);onStage?.(v.stage)}}>{stageLabel(v.stage)}</button>)}</div>
  {selected&&<><p className="small">{selected.generated_at?`${t('Рассчитано','Calculated')}: ${new Date(selected.generated_at).toLocaleString(lang==='ru'?'ru-RU':'en-GB')}`:t('Время расчёта не записано','Calculation time not recorded')} · {selected.roster_basis||'—'}</p>
   {modelTable(selected.models,stageLabel(selected.stage))}
   {Object.entries(selected.variants||{}).filter(([key])=>key!=='raw').map(([model,raw])=><div key={model}>{Object.entries((raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>).filter(([window])=>['last3','last5','last10'].includes(window)).map(([window,data])=>{const x=data as Record<string,unknown>|null;if(!x)return null;const m:SavedModel={home:asNumber(x.home_pts),away:asNumber(x.away_pts),total:asNumber(x.total),spread:asNumber(x.spread),pace:asNumber(x.pace),home_off:asNumber(x.home_off),home_def:asNumber(x.home_def),away_off:asNumber(x.away_off),away_def:asNumber(x.away_def)};return modelTable({[model]:m},`${model.toUpperCase()} · ${window.replace('last','Last ')}`)})}</div>)}
   {selected.periods&&typeof selected.periods==='object'&&<details className="mc-disclosure"><summary>{t('Прогноз по четвертям и половинам','Quarter and half projections')}</summary><div className="mc-table-scroll"><table className="mc-calculations-table"><thead><tr><th>{t('Период','Period')}</th><th>{home}</th><th>{away}</th><th>{t('Тотал','Total')}</th><th>{t('Разница · хозяева','Home margin')}</th></tr></thead><tbody>{Object.entries(selected.periods as Record<string,unknown>).filter(([key,x])=>['q1','q2','q3','q4','h1','h2'].includes(key)&&x&&typeof x==='object').map(([key,x])=>{const p=x as Record<string,unknown>;return <tr key={key}><th>{key.toUpperCase()}</th><td>{value(p.home_pts)}</td><td>{value(p.away_pts)}</td><td>{value(p.total)}</td><td>{value(p.margin_home)}</td></tr>})}</tbody></table></div></details>}
   {selected.shot_markets&&typeof selected.shot_markets==='object'&&<details className="mc-disclosure"><summary>{t('Прогноз попаданий 2P / 3P','2P / 3P makes projections')}</summary><div className="mc-table-scroll"><table className="mc-calculations-table"><thead><tr><th>{t('Команда / матч','Team / game')}</th><th>2PM</th><th>3PM</th><th>{t('Линия 2P','2P line')}</th><th>{t('Линия 3P','3P line')}</th></tr></thead><tbody>{(['home','away','total'] as const).map(side=>{const b=(selected.shot_markets as Record<string,Record<string,Record<string,unknown>>>)[side];if(!b)return null;return <tr key={side}><th>{side==='home'?home:side==='away'?away:t('Матч','Game')}</th><td>{value(b.fg2m?.pred)}</td><td>{value(b.fg3m?.pred)}</td><td>{value(b.fg2m?.line)}</td><td>{value(b.fg3m?.line)}</td></tr>})}</tbody></table></div></details>}
   {(selected.risk_flags?.length||0)>0&&<p className="small mc-calculation-warning">{t('Метки расчёта','Calculation flags')}: {selected.risk_flags?.join(' · ')}</p>}
   <details className="mc-source-details" onToggle={e=>setDetailsOpen(e.currentTarget.open)}><summary>{t('Все сохранённые показатели и источники','All saved metrics and sources')}</summary><p className="small">{selected.source} · {selected.version||'—'} · AS-OF {date(selected.history_cutoff_at)}</p><pre className="per100-saved-json">{detailsOpen?(details.error?`HTTP ${details.error}`:JSON.stringify(details.data?.data.variants.find(v=>v.source===selected.source)?.saved_payload||selected,null,2)):null}</pre></details>
  </>}
 </>}</Load></section>;
}

export function MetaSection({base,markets,models,profileStatus}:{base:string;markets:ReadState<CenterBlock<MarketsData>>;models:ReadState<CenterBlock<ModelsData>>;profileStatus:string}){
 return <section className="panel section"><h2>Meta</h2><div className="table-scroll"><table className="per100-match-table"><thead><tr><th>Block</th><th>Status</th><th>Source / reason</th></tr></thead><tbody><tr><td>Profiles</td><td>{profileStatus}</td><td>profile_v2 + canonical AS-OF</td></tr>{[['Markets',markets],['Models',models]].map(([name,raw])=>{const read=raw as ReadState<CenterBlock<MarketsData|ModelsData>>;return <tr key={String(name)}><td>{String(name)}</td><td>{read.error||read.data?.status||'NOT_REQUESTED'}</td><td>{read.data?.source}<br/>{read.data?.reason}</td></tr>})}</tbody></table></div><p className="small">{base} · per100_data only · league + season + game_id · AS-OF game_date &lt; kickoff</p>{models.data&&<pre className="per100-uid small" style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{JSON.stringify(models.data.data,null,2)}</pre>}</section>;
}
