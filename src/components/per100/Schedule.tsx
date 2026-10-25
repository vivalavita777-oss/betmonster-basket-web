"use client";

import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import type {League,Leagues,Schedule as ScheduleDTO,ScheduleGame} from '@/lib/per100/types';
import {useLocale} from './Per100Shell';

type ScheduleFilter='auto'|'all'|'live'|'scheduled'|'finished';
const PAGE_SIZE=50;
let leaguesRequest:Promise<Leagues>|null=null;

function fetchLeagues():Promise<Leagues>{
 if(!leaguesRequest){
  leaguesRequest=(async()=>{
   const response=await fetch('/api/backend/api/v2/leagues',{cache:'no-store'});
   if(!response.ok)throw Error(String(response.status));
   return await response.json() as Leagues;
  })();
  void leaguesRequest.catch(()=>{leaguesRequest=null});
 }
 return leaguesRequest;
}

function localDateValue(date=new Date()){
 return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

function addCalendarDays(value:string,days:number){
 const [year,month,day]=value.split('-').map(Number);
 const date=new Date(Date.UTC(year,month-1,day+days));
 return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,'0')}-${String(date.getUTCDate()).padStart(2,'0')}`;
}

function formatGameDate(value:string|null,lang:string){
 return value?new Date(value).toLocaleString(lang==='ru'?'ru-RU':'en-GB',{dateStyle:'medium',timeStyle:'short'}):'—';
}

function formatCalendarDate(value:string,lang:string){
 return new Date(`${value}T00:00:00Z`).toLocaleDateString(lang==='ru'?'ru-RU':'en-GB',{timeZone:'UTC',dateStyle:'medium'});
}

function gameCardStatus(game:ScheduleGame,t:(ru:string,en:string)=>string){
 if(!game.has_game_summary)return t('Карточка матча пока не подключена','Game card not connected yet');
 return game.has_game_flow_v2?`Game Flow V2${game.publication_status&&game.publication_status!=='PUBLISHED_VERIFIED'?' · '+game.publication_status:''}`:t('Game Flow пока недоступен','Game Flow not available yet');
}

export function Schedule({initialSeason,leaguePage=false}:{initialSeason?:string;leaguePage?:boolean}){
 const {lang,t}=useLocale();
 const [leagues,setLeagues]=useState<League[]>([]);
 const [leaguesError,setLeaguesError]=useState('');
 const [leaguesLoaded,setLeaguesLoaded]=useState(false);
 const [league,setLeague]=useState(leaguePage?'euroleague':'');
 const [season,setSeason]=useState(initialSeason||'');
 const [date,setDate]=useState('');
 const [timezone,setTimezone]=useState('');
 const [status,setStatus]=useState<ScheduleFilter>('auto');
 const [offset,setOffset]=useState(0);
 const [data,setData]=useState<ScheduleDTO|null>(null);
 const [error,setError]=useState('');
 const autoFallbackFinished=useRef(false);

 useEffect(()=>{
  setDate(localDateValue());
  setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC');
 },[]);

 useEffect(()=>{
  let active=true;
  setLeaguesError('');
  fetchLeagues()
   .then(payload=>{if(active){setLeagues(payload.leagues||[]);setLeaguesLoaded(true)}})
   .catch(reason=>{if(active){setLeaguesError(reason instanceof Error?reason.message:String(reason));setLeaguesLoaded(true)}});
  return()=>{active=false};
 },[]);

 useEffect(()=>{
  if(!date||!timezone||!leaguesLoaded)return;
  const controller=new AbortController();
  setData(null);
  setError('');

  const requestSchedule=async(requestedStatus:Exclude<ScheduleFilter,'auto'>,limit=PAGE_SIZE,requestOffset=offset)=>{
   const query=new URLSearchParams({date,timezone,status:requestedStatus,limit:String(limit),offset:String(requestOffset)});
   if(league)query.set('league',league);
   if(season)query.set('season',season);
   const response=await fetch(`/api/backend/api/v2/schedule?${query.toString()}`,{signal:controller.signal,cache:'no-store'});
   if(!response.ok)throw Error(String(response.status));
   return response.json() as Promise<ScheduleDTO>;
  };

  const load=async()=>{
   let result:ScheduleDTO;
   if(status==='all'){
    result=await requestSchedule('all');
   }else if(status==='auto'){
    const dateOptions=await requestSchedule('all',1,0);
    if(autoFallbackFinished.current){
     const finished=await requestSchedule('finished');
     result={...finished,available_dates:dateOptions.available_dates};
    }else{
     const live=await requestSchedule('live');
     const scheduled=await requestSchedule('scheduled');
     if(!live.items.length&&!scheduled.items.length&&offset===0){
      autoFallbackFinished.current=true;
      const finished=await requestSchedule('finished');
      result={...finished,available_dates:dateOptions.available_dates};
     }else{
      result={...live,items:[...live.items,...scheduled.items],available_dates:dateOptions.available_dates,
       next_offset:live.next_offset!==null||scheduled.next_offset!==null?offset+PAGE_SIZE:null};
     }
    }
   }else{
    const dateOptions=await requestSchedule('all',1,0);
    const filtered=await requestSchedule(status);
    result={...filtered,available_dates:dateOptions.available_dates};
   }
   if(!controller.signal.aborted)setData(result);
  };

  load().catch(reason=>{if(reason.name!=='AbortError')setError(reason.message)});
  return()=>controller.abort();
 },[date,timezone,league,season,status,offset,leaguesLoaded]);

 const selectedLeague=leagues.find(item=>item.slug===league);
 const seasonOptions=[...new Set((league?selectedLeague?.seasons||[]:leagues.flatMap(item=>item.seasons)).map(item=>String(item.season)))];
 seasonOptions.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const dateOptions=[...new Set([date,...(data?.available_dates||[])].filter(Boolean))].sort();
 const rows=data?.items||[];
 const coverage=leagues.filter(item=>!league||item.slug===league).flatMap(item=>item.seasons)
  .filter(item=>!season||String(item.season)===season);
 const hasPartialCoverage=Boolean(season&&coverage.some(item=>item.game_flow_v2!==null&&item.finished>item.game_flow_v2));

 const resetPagination=()=>{
  setOffset(0);
  autoFallbackFinished.current=false;
 };
 const changeStatus=(value:ScheduleFilter)=>{
  setStatus(value);
  resetPagination();
 };
 const changeDate=(value:string)=>{
  setDate(value);
  resetPagination();
 };
 const changeDateBy=(days:number)=>changeDate(addCalendarDays(date,days));
 const heading=leaguePage?(selectedLeague?.name||'EuroLeague'):t('Расписание','Schedule');

 const renderCard=(game:ScheduleGame)=>{
  const calculation=game.calculation?.variants.find(v=>v.stage===game.calculation?.selected_stage);
  const prediction=calculation?.models.m2;
  const projected=game.status==='scheduled'&&game.home_score==null&&game.away_score==null&&Boolean(prediction);

  const content=<>
   <div className="game-top"><span>{formatGameDate(game.game_date,lang)} · {game.league}</span><span className={`tag ${game.status==='finished'?'green':game.status==='live'?'red':'gold'}`}>{game.status||'—'}</span></div>
   {[[game.home_team,game.home_score],[game.away_team,game.away_score]].map(([name,score],index)=>{
    const teamName=typeof name==='string'&&name?name:'—';
    return <div key={index} className="game-team"><span className="abbr">{teamName==='—'?'—':teamName.slice(0,3).toUpperCase()}</span>{teamName}<span className="score">{score??(projected?(index===0?prediction?.home:prediction?.away):null)??'—'}</span></div>;
   })}
   <div className="small">{Object.keys(game.team_home_q||{}).map(quarter=><span key={quarter} style={{marginRight:12}}>Q{quarter} {game.team_home_q?.[quarter]??'—'}:{game.team_away_q?.[quarter]??'—'}</span>)}</div>
   {projected&&<div className="small mc-schedule-projection">{t('Прогноз','Projection')} M2 · {calculation?.stage==='CONFIRMED'?t('Подтверждённый состав','Confirmed lineup'):t('Ожидаемый состав','Expected lineup')} · {t('Тотал','Total')} {prediction?.total??'—'}</div>}
   <div className="game-foot"><span>#{game.game_id} · {gameCardStatus(game,t)}</span><span>{game.has_game_summary?t('Открыть матч →','View game →'):t('Скоро','Coming soon')}</span></div>
  </>;
  const key=`${game.league_id}:${game.season}:${game.game_id}`;
  return game.has_game_summary
   ?<Link className="game" key={key} href={`/games/${encodeURIComponent(game.league_slug)}/${encodeURIComponent(game.season)}/${encodeURIComponent(game.game_id)}`}>{content}</Link>
   :<div className="game" key={key} aria-disabled="true" title={t('Карточка матча ещё не подключена','Game summary is not connected yet')}>{content}</div>;
 };

 return <>
  <div className="header">
   <div><span className="eyebrow">PER100 / {leaguePage?(selectedLeague?.name||'EuroLeague'):t('Баскетбол','Basketball')}</span><h1>{heading}</h1><p>{t('Официальный счёт · время в вашем часовом поясе','Official score · times in your timezone')}{timezone?` · ${timezone}`:''}</p></div>
   <div className="filters">
    <label>{t('Лига','League')} <select aria-label="League" value={league} onChange={event=>{setLeague(event.target.value);setSeason('');resetPagination()}}><option value="">{t('Все лиги','All leagues')}</option>{leagues.map(item=><option key={`${item.league_id}:${item.slug}`} value={item.slug}>{item.name}</option>)}</select></label>
    <label>{t('Сезон','Season')} <select aria-label="Season" value={season} onChange={event=>{setSeason(event.target.value);resetPagination()}}><option value="">{t('Все сезоны','All seasons')}</option>{seasonOptions.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    <label>{t('Дата','Date')} <select aria-label="Date" value={date} onChange={event=>changeDate(event.target.value)} disabled={!date}><option value={date}>{date?formatCalendarDate(date,lang):t('Сегодня','Today')}</option>{dateOptions.filter(value=>value!==date).map(value=><option key={value} value={value}>{formatCalendarDate(value,lang)}</option>)}</select></label>
    <button className="btn" type="button" aria-label={t('Предыдущий день','Previous day')} onClick={()=>changeDateBy(-1)} disabled={!date}>←</button>
    <button className="btn" type="button" aria-label={t('Следующий день','Next day')} onClick={()=>changeDateBy(1)} disabled={!date}>→</button>
   </div>
  </div>

  {hasPartialCoverage&&<div className="alert" role="status">{season}: {t('покрытие Game Flow V2 неполное; расписание включает матчи независимо от наличия аналитики.','Game Flow V2 coverage is partial; Schedule includes games regardless of analytics availability.')}</div>}

  <div className="pillbar" style={{margin:'17px 0'}}>{([
   ['auto',t('Live + предстоящие','Live + scheduled')],
   ['all',t('Все','All')],
   ['live','Live'],
   ['scheduled',t('Предстоящие','Scheduled')],
   ['finished',t('Завершённые','Finished')],
  ] as [ScheduleFilter,string][]).map(([value,label])=><button key={value} className={status===value?'active':''} onClick={()=>changeStatus(value)}>{label}</button>)}</div>

  {leaguesError&&<p className="small" role="status">{t('Список лиг временно недоступен','League list is temporarily unavailable')}: {leaguesError}</p>}
  {error?<div role="alert" className="empty">{t('Не удалось загрузить расписание','Unable to load schedule')}: {error}</div>
   :!data?<p role="status">{t('Загрузка…','Loading…')}</p>
   :!rows.length?<div className="empty">{t('На выбранную дату матчей нет','No games on the selected date')}</div>
   :<div className="schedule">{rows.map(renderCard)}</div>}

  <div className="filters" style={{marginTop:20}}><button className="btn" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-PAGE_SIZE))}>← {t('Назад','Previous')}</button><button className="btn" disabled={data?.next_offset==null} onClick={()=>setOffset(data!.next_offset!)}>{t('Далее','Next')} →</button></div>
 </>;
}
