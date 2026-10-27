"use client";
import {useState} from 'react';
import type {CenterBlock} from '@/lib/per100/types';
import {useLocale} from './Per100Shell';
import {useRead} from './MatchCenter';

type Cell=string|number|null;
type Player={player_id:string;player_name:string;games:number;rows:Cell[][];metric_games:Record<string,Record<string,number>>};
type Data={team_side:string;window:string;side:string;window_sec:string;columns:string[];players:Player[];sample?:{games_available:number;games_saved:number}};
const clock=(v:Cell|undefined)=>typeof v==='number'?`${Math.floor(Math.round(v)/60)}:${String(Math.round(v)%60).padStart(2,'0')}`:'—';
const compactClock=(v:Cell|undefined)=>typeof v==='number'&&Number.isFinite(v)?`${Math.floor(Math.round(v)/60)}.${String(Math.round(v)%60).padStart(2,'0')}`:'—';
const num=(v:Cell|undefined)=>typeof v==='number'?v.toFixed(1):'—';

export function PlayerSegments({base,home,away,nba}:{base:string;home:string;away:string;nba:boolean}){
 const {t}=useLocale();const [team,setTeam]=useState('home');const [window,setWindow]=useState('season');
 const [venue,setVenue]=useState('all');const [width,setWidth]=useState('quarter');const [playerId,setPlayerId]=useState('');const [more,setMore]=useState(false);
 const read=useRead<CenterBlock<Data>>(`${base}/player-segments?team_side=${team}&window=${window}&side=${venue}&window_sec=${width}`);
 const data=read.data?.data;
 const current=data?.team_side===team&&data.window===window&&data.side===venue&&data.window_sec===width?read.data:null;
 const selected=current?.data.players.find(p=>p.player_id===playerId)||current?.data.players[0];
 const at=(row:Cell[],key:string)=>row[data?.columns.indexOf(key)??-1];
 const choices=(items:Array<[string,string]>,value:string,set:(v:string)=>void)=><div className="segButtonGroup">{items.map(([key,label])=><button type="button" key={key} className={'segChoice'+(value===key?' isActive':'')} aria-pressed={value===key} onClick={()=>{set(key);setPlayerId('')}}>{label}</button>)}</div>;
 return <section className="panel segRoot" data-testid="player-segments">
  <h2>{t('Отрезки игроков','Player segments')}</h2>
  <p className="small">{t('Личная статистика · среднее за сыгранный матч. Попадания / попытки.','Personal statistics · mean per appearance. Makes / attempts.')}</p>
  <div className="segControls">
   <div className="segControlLine">{choices([['home',home],['away',away]],team,setTeam)}</div>
   <div className="segControlLine">{choices([['season','Season'],['last5','L5'],['last10','L10']],window,setWindow)}{choices([['all','Overall'],['home','Home'],['away','Away']],venue,setVenue)}</div>
   <div className="segControlLine">{choices([['quarter',t('Четверть','Quarter')],['300','5:00'],...(nba?[['360','6:00'] as [string,string]]:[])],width,setWidth)}</div>
  </div>
  {read.error?<p role="alert">{t('Не удалось загрузить отрезки','Could not load segments')}</p>:!current?<p role="status">{t('Загрузка…','Loading…')}</p>:!current.available?<p>{t('Данные отрезков игроков пока недоступны.','Player segment data is not available yet.')}</p>:selected&&<>
   <div className="segControlLine"><select aria-label={t('Игрок','Player')} value={selected.player_id} onChange={e=>setPlayerId(e.target.value)}>{current.data.players.map(p=><option key={p.player_id} value={p.player_id}>{p.player_name} · N={p.games}</option>)}</select><button type="button" className="btn" aria-pressed={more} onClick={()=>setMore(v=>!v)}>{more?t('Свернуть','Less'):t('Ещё показатели','More stats')}</button></div>
   <div className="table-scroll"><table className="per100-match-table"><thead><tr><th>{t('Отрезок','Segment')}</th><th>{t('Играл / сидел','On / off')}</th><th>{t('Очки','PTS')}</th><th>2P</th><th>3P</th>{more&&<><th>FT</th><th>REB</th><th>AST</th><th>TOV</th></>}</tr></thead><tbody>{selected.rows.map((r,index)=>{
    const metricSample=selected.metric_games[String(index)];const title=`N=${at(r,'games')}${metricSample?' · '+Object.entries(metricSample).map(([k,n])=>`${k}: N=${n}`).join('; '):''}`;
    return <tr key={`${r[0]}:${r[1]}`} title={title}><th>{String(at(r,'period'))} · {clock(at(r,'start'))}–{clock(at(r,'end'))}</th><td>{compactClock(at(r,'seconds_on'))} / {compactClock(at(r,'seconds_off'))}</td><td>{num(at(r,'points'))}</td><td>{num(at(r,'fgm_2'))} / {num(at(r,'fga_2'))}</td><td>{num(at(r,'fgm_3'))} / {num(at(r,'fga_3'))}</td>{more&&<><td>{num(at(r,'ftm'))} / {num(at(r,'fta'))}</td><td>{num(at(r,'reb'))}</td><td>{num(at(r,'ast'))}</td><td>{num(at(r,'tov'))}</td></>}</tr>
   })}</tbody></table></div>
   <p className="small">N={selected.games} · {t('сначала площадка, затем последние сыгранные матчи игрока; прочерк — нет данных.','venue filter, then the player’s latest appearances; a dash means unavailable.')}{current.data.sample&&current.data.sample.games_saved<current.data.sample.games_available?` · ${t('Подготовлено матчей','Prepared games')}: ${current.data.sample.games_saved}/${current.data.sample.games_available}`:''}</p>
  </>}
 </section>;
}
