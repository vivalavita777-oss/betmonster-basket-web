"use client";
import {useEffect,useState} from 'react';
import {useRead} from './MatchCenter';
import {useLocale} from './Per100Shell';
import type {CenterBlock} from '@/lib/per100/types';

type Person={player_id:string;name:string;status:string;starter:boolean};
type Team={type:string;players:Person[]};
type Event={id:number;kind:string;observed_at:string;initial:boolean;state:{home?:Team;away?:Team;line?:unknown;models?:unknown};previous?:{line?:unknown;models?:unknown};changes?:Array<{side:string;name:string;before?:Person;after?:Person}>};
type ChangeData={events:Event[];total:number;next_before:number|null};
export function MatchChanges({base,finished,names}:{base:string;finished:boolean;names:Record<string,string>}){
 const {t}=useLocale(),[tab,setTab]=useState('roster'),[older,setOlder]=useState<Event[]>([]),[before,setBefore]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const read=useRead<CenterBlock<ChangeData>>(`${base}/changes?limit=30&kind=${tab}`,finished?0:15000);
 useEffect(()=>{setOlder([]);setBefore(null)},[base,tab]);
 const rows=[...new Map([...(read.data?.data.events||[]),...older].map(e=>[e.id,e])).values()].sort((a,b)=>b.id-a.id).filter(e=>e.kind===tab);
 const next=before??read.data?.data.next_before;
 async function more(){if(!next||busy)return;setBusy(true);setError('');try{const r=await fetch('/api/backend'+base+`/changes?limit=30&before=${next}&kind=${tab}`,{cache:'no-store'});if(!r.ok)throw Error(String(r.status));const b:CenterBlock<ChangeData>=await r.json();setOlder(old=>[...old,...b.data.events]);setBefore(b.data.next_before??0)}catch(e){setError(String(e))}finally{setBusy(false)}}
 return <section className="content-panel match-changes" data-testid="match-changes"><div className="subnav" role="group" aria-label={t('Раздел журнала','Change log section')}>{[['roster',t('Изменения состава','Roster changes')],['market_models',t('Линия и расчёты','Lines and calculations')]].map(([key,label])=><button key={key} className={tab===key?'active':''} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</div>
 <p className="compact-note">{t('Время фиксации — МСК. Записываются только изменения; первая запись — состояние при начале наблюдения.','Observed time — Moscow. Only changes are recorded; the first entry is the state when observation started.')}</p>
 {(read.error||error)&&<p role="alert">HTTP {read.error||error}</p>}{!read.data&&!read.error&&<p>{t('Загрузка…','Loading…')}</p>}
 {read.data&&!rows.length&&<p>{t('Записей этого типа на загруженной странице пока нет.','No entries of this type on the loaded page yet.')}</p>}
 {rows.map(e=><article className="change-entry" key={e.id}><div className="row"><b>{new Date(e.observed_at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})}</b><span className="tag">{e.initial?t('Начальный снимок','Initial snapshot'):t('Изменение','Change')}</span></div>
 {tab==='roster'?<>{!e.initial&&<ul>{e.changes?.map((c,i)=><li key={i}>{names[c.side]} · <b>{c.name}</b>: {c.before?`${c.before.status}${c.before.starter?' · '+t('старт','starter'):''}`:'—'} → {c.after?`${c.after.status}${c.after.starter?' · '+t('старт','starter'):''}`:t('нет в составе','not listed')}</li>)}</ul>}{['home','away'].map(s=>{const team=e.state[s as 'home'|'away'];return team?<div key={s}><b>{names[s]} · {team.type?.toUpperCase()||'EXPECTED'}</b><p>{t('Старт','Starters')}: {team.players.filter(p=>p.starter&&p.status!=='OUT').map(p=>p.name).join(', ')||'—'}</p><details><summary>{t('Полный состав','Full roster')}</summary>{team.players.map(p=><div key={p.player_id}>{p.name} — {p.status}{p.starter?' · '+t('старт','starter'):''}</div>)}</details></div>:null})}</>:<CompactCalculations state={e.state} previous={e.previous}/>}
 </article>)}{!!next&&<button className="history-more" disabled={busy} onClick={more}>{busy?'…':t('Показать более ранние изменения','Show older changes')}</button>}</section>;
}

function CompactCalculations({state,previous}:{state:Event['state'];previous?:Event['previous']}){
 const {t}=useLocale();const data=state as unknown as {models?:{stage?:string;m2?:{total?:number;spread?:number};m4?:{total?:number;spread?:number}};line?:{main?:Record<string,Record<string,unknown>>}};
 const old=previous as typeof data|undefined;
 const n=(v:unknown)=>typeof v==='number'?String(v):'—';
 const change=(a:unknown,b:unknown)=>old&&a!==b?`${n(a)} → ${n(b)}`:n(b);
 return <><table className="mean-table"><thead><tr><th>{t('Модель','Model')}</th><th>{t('Тотал','Total')}</th><th>{t('Разница хозяев','Home margin')}</th></tr></thead><tbody>{(['m2','m4'] as const).map(k=><tr key={k}><td>{k.toUpperCase()}</td><td>{change(old?.models?.[k]?.total,data.models?.[k]?.total)}</td><td>{change(old?.models?.[k]?.spread,data.models?.[k]?.spread)}</td></tr>)}</tbody></table><p>{t('Тип расчёта','Calculation stage')}: {data.models?.stage||'—'}</p><table className="mean-table"><thead><tr><th>{t('Рынок','Market')}</th><th>{t('Линия','Line')}</th><th>{t('Коэффициенты','Odds')}</th></tr></thead><tbody>{Object.entries(data.line?.main||{}).map(([k,v])=><tr key={k}><td>{({totals:t('Тотал','Total'),spreads:t('Фора хозяев','Home handicap'),it1:t('ИТ хозяев','Home total'),it2:t('ИТ гостей','Away total'),moneyline:t('Победа','Winner')} as Record<string,string>)[k]||k}</td><td>{change(old?.line?.main?.[k]?.line??old?.line?.main?.[k]?.hcp1,v?.line??v?.hcp1)}</td><td>{change(old?.line?.main?.[k]?.O??old?.line?.main?.[k]?.w1,v?.O??v?.w1)} / {change(old?.line?.main?.[k]?.U??old?.line?.main?.[k]?.w2,v?.U??v?.w2)}</td></tr>)}</tbody></table></>;
}
