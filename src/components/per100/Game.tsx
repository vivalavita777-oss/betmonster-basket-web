"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';
import type {GameSummary,Flow,Segment,Page,Possession,Event,CenterBlock,MarketsData,ModelsData,TeamFormData,PrematchData} from '@/lib/per100/types';
import {useLocale} from './Per100Shell';
import {MetricCard,number} from './MetricCard';
import {useRead,PregameProfiles,MarketHero,CalculationsSection,LineMarketsSection,TeamFormSection,PlayersSection,SegmentsSection,ResultSection,SignalsSection,MetaSection,type MarketWindow,type Venue} from './MatchCenter';

function EventList({page}:{page:Page<Event>|null}){const {t}=useLocale();return <div className="table-scroll"><table><thead><tr><th>#</th><th>{t('Время','Clock')}</th><th>{t('Команда / действие','Team / action')}</th><th>{t('Счёт','Score')}</th><th>{t('Качество','Quality')}</th></tr></thead><tbody>{page?.items.map(e=><tr key={e.event_uid} title={e.event_uid}><td>{e.event_seq}</td><td>Q{e.period} · {e.clock}<br/><span className="small">{e.game_elapsed_sec}s</span></td><td>{e.team_name||e.event_side||'—'}<br/>{e.event_type}</td><td>{e.score_home_before}:{e.score_away_before} → {e.score_home_after}:{e.score_away_after}</td><td>{e.event_quality_status}</td></tr>)}</tbody></table>{page&&!page.items.length&&<p>{t('Нет событий','No events')}</p>}</div>}

function LinkedEvents({base,uid}:{base:string;uid:string}){const {t}=useLocale();const [cursor,setCursor]=useState(0);const {data,error}=useRead<Page<Event>>(`${base}/events?possession_uid=${encodeURIComponent(uid)}&limit=100&cursor=${cursor}`);return error?<p role="alert">{error}</p>:data?<><EventList page={data}/>{data.next_cursor!=null&&<button className="btn" onClick={()=>setCursor(data.next_cursor!)}>{t('Ещё события','More events')}</button>}</>:<p role="status">…</p>}

function DrillDown({base,segment}:{base:string;segment:Segment}){
 const {t}=useLocale();const [tab,setTab]=useState('possessions');const [cursor,setCursor]=useState(0);const [expanded,setExpanded]=useState<string|null>(null);
 const period=segment.label.startsWith('OT')?4+Number(segment.label.match(/OT(\d+)/)?.[1]):Number(segment.label.match(/Q(\d+)/)?.[1]);const offset=period<=4?(period-1)*600:2400+(period-5)*300;const [start,end]=segment.intervals[0];
 const query=`period=${period}&from_sec=${start-offset}&to_sec=${end-offset}&cursor=${cursor}&limit=50`;
 const {data:poss,error:possError}=useRead<Page<Possession>>(tab==='possessions'?`${base}/possessions?${query}&basis=end`:null);
 const {data:events,error:eventError}=useRead<Page<Event>>(tab==='events'?`${base}/events?${query}&basis=event`:null);
 const next=tab==='possessions'?poss?.next_cursor:events?.next_cursor;
 return <section className="panel section" data-testid="drill-down"><div className="panel-head"><h3>{t('Детализация','Drill-down')} · {segment.label}</h3><span className="tag">{tab==='possessions'?'POSSESSION_END':'EVENT_TIME'}</span></div><div className="tabline"><button className={tab==='possessions'?'active':''} onClick={()=>{setTab('possessions');setCursor(0)}}>{t('Владения','Possessions')}</button><button className={tab==='events'?'active':''} onClick={()=>{setTab('events');setCursor(0)}}>PBP Events</button></div><p className="small">{t('Состав списков может различаться: событие и завершение владения могут попасть в разные интервалы.','Lists may differ: an event and its possession endpoint can belong to different windows.')}</p>
 {(possError||eventError)&&<p role="alert">{possError||eventError}</p>}
 {tab==='events'?events?<EventList page={events}/>:<p role="status">…</p>:!poss?<p role="status">…</p>:<div>{poss.items.map(p=><div className="per100-possession" key={p.possession_uid}><button className="side-item" aria-expanded={expanded===p.possession_uid} onClick={()=>setExpanded(expanded===p.possession_uid?null:p.possession_uid)}><span>#{p.game_possession_no} · {p.offense_side} · {p.game_elapsed_sec_start}–{p.game_elapsed_sec_end}s · {number(p.duration_sec)}s<br/><span className="small">{p.end_reason} · {t('Очки атаки / защиты','Offense / defense points')}: {p.points_offense??'—'} / {p.points_defense??'—'}</span></span><span className="tag">{p.possession_row_quality_status} {expanded===p.possession_uid?'−':'+'}</span></button>{expanded===p.possession_uid&&<><p className="small per100-uid">{p.possession_uid}</p><LinkedEvents base={base} uid={p.possession_uid}/></>}</div>)}{!poss.items.length&&<p>{t('Нет завершённых владений','No completed possessions')}</p>}</div>}
 <div className="filters" style={{marginTop:12}}><button className="btn" disabled={!cursor} onClick={()=>setCursor(0)}>{t('В начало','First page')}</button><button className="btn" disabled={next==null} onClick={()=>setCursor(next!)}>{t('Ещё','More')} →</button></div></section>
}

function quarterNumber(key:string){return /^ot/i.test(key)?4+Number(key.slice(2)):Number(key.replace(/^q/i,''))}
function quarterLabel(key:string){const n=quarterNumber(key);return Number.isFinite(n)?n>4?`OT${n-4}`:`Q${n}`:key}

export function Game({league,season,gameId}:{league:string;season:string;gameId:string}){
 const {t,lang}=useLocale();
 const isEuroLeague=league.toLowerCase()==='euroleague';
 const base=`/api/v2/games/${encodeURIComponent(league)}/${encodeURIComponent(season)}/${encodeURIComponent(gameId)}`;
 const [window,setWindow]=useState(200);
 const [period,setPeriod]=useState('Q1');
 const [selected,setSelected]=useState<string|null>(null);
 const [basis,setBasis]=useState<'event_time'|'possession_end'>('event_time');
 const [activeTab,setActiveTab]=useState<'lines'|'form'|'segments'|'players'|'signals'|'recommendations'|'result'|'meta'|'flow'|'models'>('lines');
 const [tabReadyFor,setTabReadyFor]=useState('');
 const [profileWindow,setProfileWindow]=useState('season');
 const [profileSide,setProfileSide]=useState('all');
 const [profileStatus,setProfileStatus]=useState('LOADING');
  const [teamFormStatus,setTeamFormStatus]=useState('LOADING');
  const [ratingWindows,setRatingWindows]=useState<Record<'home'|'away','season'|'last5'|'last10'>>({home:'season',away:'season'});
  const [venues,setVenues]=useState<Record<'home'|'away',Venue>>({home:'all',away:'all'});
  const [calculationStage,setCalculationStage]=useState('CONFIRMED');
 const [coverageWindow,setCoverageWindow]=useState<MarketWindow>('season');
 const summary=useRead<GameSummary>(`${base}/summary`);
 const g=summary.data?.game;
 const markets=useRead<CenterBlock<MarketsData>>(g?`${base}/markets`:null);
  const teamForm=useRead<CenterBlock<TeamFormData>>(g&&tabReadyFor===base&&['lines','form'].includes(activeTab)?`${base}/team-form`:null);
  const teamFormProfileHome=useRead<CenterBlock<PrematchData>>(g&&tabReadyFor===base&&activeTab==='form'?`${base}/prematch?window=${league==='nba'?ratingWindows.home:'season'}&side=${venues.home}`:null);
  const teamFormProfileAway=useRead<CenterBlock<PrematchData>>(g&&tabReadyFor===base&&activeTab==='form'?`${base}/prematch?window=${league==='nba'?ratingWindows.away:'season'}&side=${venues.away}`:null);
  const models=useRead<CenterBlock<ModelsData>>(g&&(g.status==='scheduled'||['models','meta'].includes(activeTab))?`${base}/models`:null);
  const pregame=useRead<CenterBlock<PrematchData>>(g&&tabReadyFor===base&&activeTab==='meta'?`${base}/prematch?window=${profileWindow}&side=${profileSide}`:null);
 const selectedCalculation=models.data?.data.variants.find(v=>v.stage===calculationStage)||models.data?.data.variants.find(v=>v.stage==='CONFIRMED')||models.data?.data.variants.find(v=>v.stage==='EXPECTED');
 const forecast=selectedCalculation?.models.m2;
 const flowUrl=isEuroLeague&&g?.has_game_flow_v2?`${base}/flow?window_sec=${window}`:null;
 const flow=useRead<Flow>(flowUrl);
 const f=flow.data;
 const canShowFlowTab=Boolean(isEuroLeague&&g?.has_game_flow_v2);
 const segments=f?.segments.filter(s=>s.label.startsWith(period+':'))||[];
 const active=segments.find(s=>s.label===selected);
 const display=period==='MATCH'?f?.match:active||f?.periods[period];
 const homeName=g?.home_team||'—';
 const awayName=g?.away_team||'—';
 const leagueName=g?.league||league;
 const seasonName=g?.season||season;
 const quarterKeys=[...new Set([...Object.keys(g?.team_home_q||{}),...Object.keys(g?.team_away_q||{})])]
  .sort((a,b)=>quarterNumber(a)-quarterNumber(b));
 const status=g?.status||'—';
  const dateText=g?.game_date?new Date(g.game_date).toLocaleString(lang==='ru'?'ru-RU':'en-GB'):'—';
  const currentProfileStatus=pregame.error?'HTTP '+pregame.error:pregame.data?.status||profileStatus;

 useEffect(()=>{
  if(!g)return;
  setActiveTab(g.status==='finished'?(canShowFlowTab?'flow':'result'):'lines');
  setTabReadyFor(base);
 },[base,canShowFlowTab,g?.game_id,g?.status]);
 useEffect(()=>{
  if(activeTab==='flow'&&(flow.error||(flow.data&&!flow.data.available)))setActiveTab('result');
 },[flow.error,flow.data?.available,activeTab]);

 if(summary.error)return <div className="empty" role="alert">{t('Матч недоступен','Game unavailable')}: {summary.error}</div>;
 if(!g)return <p role="status">{t('Загрузка…','Loading…')}</p>;

 const analyticsNote=flow.error
  ?t('Game Flow сейчас не удалось загрузить. Результат матча остаётся доступен.','Game Flow could not be loaded. The game result is still available.')
  :isEuroLeague&&!g.has_game_flow_v2
   ?t('Game Flow V2 не опубликован для этого матча.','Game Flow V2 is not published for this game.')
   :league==='acb-liga'&&g.publication_status==='PUBLISHED_PARTIAL'
    ?t('Game Flow V2 опубликован частично (PUBLISHED_PARTIAL). API пока не открывает этот раздел для ACB.','Game Flow V2 is partially published (PUBLISHED_PARTIAL). The API does not expose it for ACB yet.')
   :league==='acb-liga'&&g.has_game_flow_v2
    ?t('Game Flow V2 опубликован, но API пока не открывает этот раздел для ACB.','Game Flow V2 is published, but the API does not expose it for ACB yet.')
    :league==='acb-liga'
     ?t('Game Flow V2 не опубликован для этого матча.','Game Flow V2 is not published for this game.')
     :!isEuroLeague
      ?t('Game Flow для этой лиги пока не подключён. Остальные аналитические разделы независимы.','Game Flow is not connected for this league yet. Other analytics sections are independent.')
      :null;

 return <>
  <div className="header">
   <div>
    <Link className="eyebrow" href="/schedule">PER100 / {leagueName} / {seasonName} / #{gameId}</Link>
   <h1 className="mc-game-title"><span>{homeName}</span><MarketHero read={markets} side="HOME" kickoff={g.game_date}/><span className="mc-game-vs">—</span><span>{awayName}</span><MarketHero read={markets} side="AWAY" kickoff={g.game_date}/></h1>
    <p>{t('Сезон','Season')} {seasonName}{g.round?` · ${t('Тур','Round')} ${g.round}`:''} · {dateText} · <span className={`tag ${status==='finished'?'green':status==='scheduled'?'gold':''}`}>{status}</span></p>
   </div>
   <div className="per100-score">
    <b>{g.home_score??(status==='scheduled'?forecast?.home:null)??'—'} : {g.away_score??(status==='scheduled'?forecast?.away:null)??'—'}</b>
    {status==='scheduled'&&g.home_score==null&&g.away_score==null&&forecast&&<div className="small">{t('Прогноз','Projection')} M2 · {selectedCalculation?.stage} · {t('не счёт','not score')}</div>}
    {g.score_basis&&g.home_score!=null&&g.away_score!=null&&<div className="small">{g.score_basis}</div>}
   </div>
  </div>
  {quarterKeys.length>0&&<div className="pillbar">{quarterKeys.map(q=><span className="tag" key={q}>{quarterLabel(q)} · {g.team_home_q?.[q]??'—'}:{g.team_away_q?.[q]??'—'}</span>)}</div>}
  <div className="tabline" role="tablist" aria-label={t('Раздел матча','Game sections')}>
   {(['lines','form','segments','models','players','signals','recommendations','result','meta'] as const).map((tab,index)=>{const labels=[t('Линии','Line Markets'),t('Форма команд','Team Form'),t('Отрезки','Segments'),t('Расчёты','Projections'),t('Игроки','Players'),t('Сигналы','Signals'),t('Рекомендации','Recommendations'),t('Результат','Result'),t('Мета','Meta')];return <button key={tab} role="tab" aria-selected={activeTab===tab} className={activeTab===tab?'active':''} onClick={()=>setActiveTab(tab)}>{labels[index]}</button>})}
   {canShowFlowTab&&<button role="tab" aria-selected={activeTab==='flow'} className={activeTab==='flow'?'active':''} onClick={()=>setActiveTab('flow')}>{t('Ход матча','Game Flow')}</button>}
  </div>

  {activeTab==='lines'&&<LineMarketsSection markets={markets} teamForm={teamForm} venues={venues} coverageWindow={coverageWindow} onCoverageWindow={setCoverageWindow} kickoff={g.game_date} homeTeam={homeName} awayTeam={awayName}/>}
  {activeTab==='form'&&<TeamFormSection read={teamForm} league={league} ratingWindows={ratingWindows} onRatingWindowChange={(side,window)=>setRatingWindows(current=>({...current,[side]:window}))} venues={venues} homeProfile={teamFormProfileHome} awayProfile={teamFormProfileAway} onVenueChange={(side,venue)=>setVenues(current=>({...current,[side]:venue}))} onState={setTeamFormStatus}/>}
  {activeTab==='segments'&&<SegmentsSection key={base} base={base} home={homeName} away={awayName}/>}
  {activeTab==='models'&&<CalculationsSection selectedStage={calculationStage} onStage={setCalculationStage} base={base} read={models} home={homeName} away={awayName}/>}
  {activeTab==='players'&&<PlayersSection base={base} window={profileWindow} side={profileSide} finished={status==='finished'}/>}
  {activeTab==='signals'&&<SignalsSection base={base}/>}
  {activeTab==='recommendations'&&<SignalsSection base={base} recommendations/>}
  {activeTab==='meta'&&<><details className="mc-source-details"><summary>{t('Командные профили до матча','Pregame team profiles')}</summary><PregameProfiles base={base} gameId={gameId} window={profileWindow} side={profileSide} onWindow={setProfileWindow} onSide={setProfileSide} onState={setProfileStatus}/></details><MetaSection base={base} markets={markets} models={models} profileStatus={currentProfileStatus||teamFormStatus}/></>}
  {activeTab==='result'&&<ResultSection base={base}>
   <p>{homeName} — {awayName} · {g.home_score??(status==='scheduled'?forecast?.home:null)??'—'} : {g.away_score??(status==='scheduled'?forecast?.away:null)??'—'}</p>
   {quarterKeys.length>0&&<p className="small">{quarterKeys.map(q=>`${quarterLabel(q)} ${g.team_home_q?.[q]??'—'}:${g.team_away_q?.[q]??'—'}`).join(' · ')}</p>}
   {analyticsNote&&<div className="empty" role="status" data-testid="analytics-availability">{analyticsNote}</div>}
  </ResultSection>}

  {activeTab==='flow'&&canShowFlowTab&&<section className="section">
   <div className="section-head"><div><span className="eyebrow">Canonical PBP · Published V2</span><h2>Game Flow</h2><p>{t('Отдельные основания: время события, завершение владения, пересечение интервала.','Separate bases: event time, possession endpoint, interval overlap.')}</p></div><div className="pillbar">{[[120,'2:00'],[200,'3:20'],[300,'5:00']].map(([v,label])=><button key={v} className={window===v?'active':''} onClick={()=>{setWindow(Number(v));setSelected(null)}}>{label}</button>)}</div></div>
   {flow.error?<div className="empty" role="status">{t('Game Flow сейчас недоступен. Результат матча остаётся доступен.','Game Flow is currently unavailable. The game result remains available.')}</div>:!f?<p role="status">{t('Загрузка Game Flow…','Loading Game Flow…')}</p>:!f.available?<div className="empty">{t('Game Flow V2 не опубликован для этого матча','Game Flow V2 is unpublished for this game')}</div>:<>
    {f.match&&Object.values(f.match.teams).some(b=>(b.possession_end.non_offense_points_in_possessions?.value??0)>0)&&<div className="alert" role="status">{t('Качество C: есть очки защищающейся стороны внутри чужих владений. Официальный счёт и очки завершённых атак имеют разные основания.','Quality C: non-offense points occur inside opposing possessions. Official score and settled offense points have different bases.')}</div>}
    <div className="tabline">{['MATCH',...Object.keys(f.periods)].map(q=><button key={q} className={period===q?'active':''} onClick={()=>{setPeriod(q);setSelected(null)}}>{q}</button>)}</div>
    {period!=='MATCH'&&<div className="panel"><div className="panel-head"><h3>{period} · {t('очки в интервале','points per window')}</h3><div className="pillbar"><button className={basis==='event_time'?'active':''} onClick={()=>setBasis('event_time')}>EVENT_TIME</button><button className={basis==='possession_end'?'active':''} onClick={()=>setBasis('possession_end')}>POSSESSION_END</button></div></div><div className="per100-flow-chart">{segments.map(s=>{const metric=basis==='event_time'?'points':'settled_possession_points';const home=s.teams.HOME[basis][metric].value;const away=s.teams.AWAY[basis][metric].value;return <button key={s.label} className={`per100-flow-window ${selected===s.label?'active':''}`} aria-label={s.label} aria-pressed={selected===s.label} onClick={()=>setSelected(s.label)}><div className="per100-flow-bars"><span style={{height:home==null?'0':`${Math.max(home*3,2)}px`}}><b>{number(home,0)}</b></span><span style={{height:away==null?'0':`${Math.max(away*3,2)}px`}}><b>{number(away,0)}</b></span></div><span>{s.label.split(':')[1]}s</span></button>})}</div><div className="chart-legend"><span><i className="dot"/>{homeName}</span><span><i className="dot alt"/>{awayName}</span><span>{basis}</span></div><p className="small">{t('Выберите интервал для раскрытия владений и событий.','Select a window to reveal possessions and events.')}</p></div>}
    {f.publication_status&&f.publication_status!=='PUBLISHED_VERIFIED'&&<p className="mc-flow-warning" role="status">{f.publication_status} · {t('Данные доступны. Качество и причины указаны у каждого показателя.','Data is available. Each metric includes its quality and reasons.')}</p>}
    {display&&<div className="grid2 section">{['HOME','AWAY'].map(side=>{const b=display.teams[side];if(!b)return null;return <div className="panel" key={side}><div className="panel-head"><h3>{side==='HOME'?homeName:awayName}</h3><span className="tag">{display.label}</span></div><h3>EVENT_TIME</h3><div className="stats-grid per100-metrics"><MetricCard label={t('Очки по времени события','Event points')} metric={b.event_time.points}/>{[['fgm_2','fga_2','2P'],['fgm_3','fga_3','3P'],['ftm','fta','FT']].map(([made,attempt,label])=><div className="kpi" key={label}><div className="key">{label} · EVENT_TIME</div><div className="value">{number(b.event_time[made]?.value,0)}/{number(b.event_time[attempt]?.value,0)}</div><div className="small">{b.event_time[made]?.quality} · {b.event_time[attempt]?.quality}</div></div>)}</div><h3 style={{margin:'18px 0 12px'}}>POSSESSION_END</h3><div className="stats-grid per100-metrics"><MetricCard label={t('Завершённые владения','Completed possessions')} metric={b.possession_end.completed_possessions}/><MetricCard label={t('Очки атак','Settled offense points')} metric={b.possession_end.settled_possession_points}/><MetricCard label="Settled PPP" metric={b.possession_end.settled_ppp}/><MetricCard label={t('Средняя полная длительность','Mean full duration')} metric={b.possession_end.completed_duration_mean_sec}/><MetricCard label={t('Медиана','Median')} metric={b.possession_end.completed_duration_median_sec}/><MetricCard label="P25 / seconds" metric={b.possession_end.completed_duration_p25_sec}/><MetricCard label="P75 / seconds" metric={b.possession_end.completed_duration_p75_sec}/><MetricCard label={t('Очки защищающейся стороны','Non-offense points')} metric={b.possession_end.non_offense_points_in_possessions}/></div><p className="small">{t('Распределение очков владения','Possession points distribution')}: {['0','1','2','3','4plus'].map(k=>`${k==='4plus'?'4+':k}: ${number(b.possession_end['possession_points_'+k]?.value,0)}`).join(' · ')}</p><h3 style={{margin:'18px 0 12px'}}>OVERLAP</h3><MetricCard label={t('Секунды контроля мяча внутри интервала','Offense control seconds within window')} metric={b.overlap.offense_control_seconds_in_window}/><details className="mc-source-details"><summary>{t('Все рассчитанные показатели интервала','All computed metrics in this interval')}</summary>{(['event_time','possession_end','overlap','derived'] as const).map(group=><div key={group}><h3>{group.toUpperCase()}</h3><div className="stats-grid per100-metrics">{Object.entries(b[group]||{}).map(([key,metric])=><MetricCard key={key} label={key} metric={metric}/>)}</div></div>)}</details></div>})}</div>}
    {active&&<DrillDown key={`${window}:${active.label}`} base={base} segment={active}/>}
    <p className="small">{t('Обновлено','Updated')}: {f.freshness.updated_at||t('время публикации не записано','publication timestamp not recorded')} · {f.source_fingerprint?.slice(0,16)}</p>
   </>}
  </section>}
 </>;
}
