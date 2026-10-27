"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';
import type {TeamProfile} from '@/lib/per100/types';
import {useLocale} from './Per100Shell';
import {TeamLogo} from './TeamLogo';
import {MetricCard,number} from './MetricCard';

export function Team({league,season,team,gameId,compact=false}:{league:string;season:string;team:string;gameId:string;compact?:boolean}){
 const {t}=useLocale();const [data,setData]=useState<TeamProfile|null>(null);const [error,setError]=useState('');const [window,setWindow]=useState('season');
 useEffect(()=>{const c=new AbortController();setData(null);setError('');fetch(`/api/backend/api/v2/teams/${league}/${season}/${encodeURIComponent(team)}/profile?mode=asof&game_id=${encodeURIComponent(gameId)}&window=${window}`,{cache:'no-store',signal:c.signal}).then(async r=>{if(!r.ok)throw Error(String(r.status));return r.json()}).then(setData).catch(e=>{if(e.name!=='AbortError')setError(e.message)});return()=>c.abort()},[league,season,team,gameId,window]);
 const p=data?.profile;const s=p?.summary_v2?.season;const flow=p?.flow_match?.for;
 return <section className="panel"><div className="panel-head"><div><span className="eyebrow">{t('Профиль ДО матча','Pregame AS-OF')} #{gameId}</span><h2 className="team-identity"><TeamLogo team={team} league={league} size={44}/>{team}</h2></div>{compact?<Link className="link" href={`/teams/${league}/${season}/${encodeURIComponent(team)}?game_id=${gameId}`}>{t('Профиль →','Profile →')}</Link>:<span className="tag">{season}</span>}</div>
 <div className="pillbar">{['season','last5','last10'].map(w=><button className={window===w?'active':''} key={w} onClick={()=>setWindow(w)}>{w==='season'?t('Сезон','Season'):w==='last5'?'L5':'L10'}</button>)}</div>
 {error?<p role="alert">{t('Профиль недоступен','Profile unavailable')}: {error}</p>:!data?<p role="status">{t('Загрузка…','Loading…')}</p>:!data.available?<div className="empty">{data.reason==='NO_HISTORY'?t('Нет предшествующей истории','No prior history'):data.reason}</div>:p&&<>
 <p className="small">AS-OF: {p.history_cutoff_at} · {t('Сформирован','Generated')}: {p.generated_at}</p>
 <div className="stats-grid per100-metrics">{['ortg','drtg','net_rtg',league==='nba'?'pace48_shared':'pace40_shared'].map(k=><div className="kpi" key={k}><div className="key">{k} · Profile V2</div><div className="value">{number(p.overview[k] as number|null)}</div><div className="small">{p.paired_rates[k]?.quality&&`${p.paired_rates[k].quality} · `}{p.overview.basis} · N={p.overview.games_used}</div></div>)}</div>
 <h3 style={{margin:'20px 0 12px'}}>Game Flow V2 · {t('суммы по предшествующим играм','pooled previous games')}</h3>
 <div className="stats-grid per100-metrics"><MetricCard label={t('Завершённые владения','Completed possessions')} metric={flow?.possession_end.completed_possessions}/><MetricCard label={t('Очки атак','Settled offense points')} metric={flow?.possession_end.settled_possession_points}/><MetricCard label="Settled PPP" metric={flow?.possession_end.settled_ppp}/><MetricCard label={t('Средняя длительность','Mean full duration')} metric={flow?.possession_end.completed_duration_mean_sec}/></div>
 {!compact&&<div className="stats-grid per100-metrics" style={{marginTop:12}}>{['completed_duration_median_sec','completed_duration_p25_sec','completed_duration_p75_sec','completed_duration_sum_sec'].map(k=><MetricCard key={k} label={k} metric={flow?.possession_end[k]}/>)}</div>}
 <p className="small">{t('Игры источника','Source games')}: {p.input_game_ids.join(', ')} · {t('Целевой матч исключён','Target game excluded')}</p>
 </>}
 </section>
}
