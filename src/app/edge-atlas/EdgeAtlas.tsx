'use client';

import { useEffect, useMemo, useState } from 'react';
import css from './edgeAtlas.module.css';

const API = '/api/backend/api/v1/public/basket/edge-atlas';
const MODES = [
  ['best','Лучшие направления',''], ['teams','Команды',''],
  ['prematch','Прематч','EXP,CONF,PREMATCH_SNAPSHOT'], ['past','Исторические','PAST_ORACLE,PERIODS_ONLY,NCAA_PAST'],
  ['live','LIVE M4','LIVE_M4'], ['period','Team Period','TEAM_PERIOD,PERIODS_ONLY'],
  ['movement','Line Movement','LINE_MOVEMENT,NCAA_MOVEMENT'], ['ncaa','NCAA','NCAA_PAST,NCAA_MOVEMENT'],
] as const;
const FIELDS = [
  ['league','Лига'],['season','Сезон'],['cohort','Выборка'],['family','Режим расчёта'],['model','Модель'],
  ['model_version','Версия модели'],['source','Источник'],['period','Период'],['market','Рынок'],['side','Сторона'],
  ['favorite_band','Цена фаворита'],['favorite_side','Сторона фаворита'],['score_state','Состояние счёта'],
  ['timing_quality','Проверка времени'],['settlement_scope','Условия расчёта'],
] as const;
const THRESHOLDS = [0, ...Array.from({length:12}, (_,i)=>i+1.5)];
const SIDES = ['OVER','UNDER','HOME','AWAY'];
const NAMES:Record<string,string>={OVER:'ТБ',UNDER:'ТМ',HOME:'Хозяева',AWAY:'Гости',TOTAL:'Тотал',SPREAD:'Фора',
  IT1:'ИТ хозяев',IT2:'ИТ гостей',WINNER:'Победитель',UNAVAILABLE:'Не подтверждено'};

type Metrics={n:number;wins:number;losses:number;push:number;hit_rate:number|null;roi:number|null;
  wilson_low:number|null;wilson_high:number|null;mean_edge:number|null;median_edge:number|null;avg_odds:number|null;
  priced_n:number;status:string};
type Slice=Metrics & {kind:'threshold'|'interval';edge_min:number;edge_max:number|null};
type Cell=Metrics & {id:string;league:string;season:string;model:string;source:string;period:string;market:string;side:string;
  family:string;venue:string;team_role:string;cohort:string;settlement_scope:string;breakdown?:Slice[];
  exclusions?:{reason:string;rows:number}[]};
type Match={game_id:string;home_team:string|null;away_team:string|null;tip_at:string;quote_at:string;calculated_at:string|null;
  line:number;forecast:number|null;price:number|null;edge:number;fact:number;result:string};
type Overview={cards:Cell[];facets:Record<string,string[]>};
type Heat={cells:Cell[];teams?:{league:string;season:string;team:string}[];source_exclusions?:{reason:string;rows:number}[]};
type MatchList={items:Match[];next_offset:number|null};

function useRead<T>(path:string|null){
  const [data,setData]=useState<T>(); const [failed,setFailed]=useState(false);
  useEffect(()=>{
    setData(undefined);setFailed(false);
    if(!path)return;
    const controller=new AbortController();
    fetch(API+path,{cache:'no-store',signal:controller.signal}).then((r)=>{
      if(!r.ok)throw Error(String(r.status));
      return r.json() as Promise<T>;
    }).then(setData).catch(()=>{if(!controller.signal.aborted)setFailed(true)});
    return ()=>controller.abort();
  },[path]);
  return {data,failed};
}

const pct=(value:number|null)=>value===null?'—':new Intl.NumberFormat('ru',{style:'percent',maximumFractionDigits:1}).format(value);
const num=(value:number|null)=>value===null?'—':new Intl.NumberFormat('ru',{maximumFractionDigits:2}).format(value);
const name=(value:string)=>NAMES[value]||value;
const time=(value:string|null)=>value?new Intl.DateTimeFormat('ru',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(value)):'—';
const wl=(cell:Metrics)=>`${num(cell.wins)} / ${num(cell.losses)} / ${num(cell.push)}`;

function Interval({cell}:{cell:Metrics}){
  return cell.wilson_low===null?<span>—</span>:<span>{pct(cell.wilson_low)}–{pct(cell.wilson_high)}</span>;
}

export function EdgeAtlas(){
  const [mode,setMode]=useState('best'),[filters,setFilters]=useState<Record<string,string>>({});
  const [edge,setEdge]=useState('1.5'),[minN,setMinN]=useState('0'),[open,setOpen]=useState<string|null>(null);
  const [kind,setKind]=useState<'threshold'|'interval'>('threshold'),[detailEdge,setDetailEdge]=useState(1.5),[offset,setOffset]=useState(0);
  const overview=useRead<Overview>('/overview');
  const options=overview.data?.facets||{};
  const families=MODES.find(([id])=>id===mode)?.[2]||'';
  const path=useMemo(()=>{
    const params=new URLSearchParams(Object.entries(filters).filter(([,value])=>value));
    params.set('edge',edge);params.set('min_n',minN);
    if(families&&!params.get('family'))params.set('family',families);
    if(mode==='ncaa')params.set('league','NCAA');
    return `/${mode==='teams'?'teams':'heatmap'}?${params}`;
  },[mode,filters,edge,minN,families]);
  const heat=useRead<Heat>(path);
  const detail=useRead<Cell>(open?`/cell?cell_id=${open}`:null);
  const slices=(detail.data?.breakdown||[]).filter((s)=>s.kind===kind);
  const selected=slices.find((s)=>s.edge_min===detailEdge);
  const matchPath=open?`/matches?cell_id=${open}&edge_min=${detailEdge}&offset=${offset}${selected?.edge_max!=null?`&edge_max=${selected.edge_max}`:''}`:null;
  const games=useRead<MatchList>(matchPath);
  const rows=Array.from(new Set((heat.data?.cells||[]).map(c=>`${c.period}:${c.market}`))).sort();
  const update=(key:string,value:string)=>{
    setFilters(old=>({...old,...(key==='league'||key==='season'?{team:''}:{}),[key]:value}));
    setOpen(null);
  };
  function inspect(id:string){setOpen(id);setDetailEdge(Number(edge));setOffset(0);setKind('threshold')}
  useEffect(()=>{if(open)document.getElementById('atlas-lab')?.scrollIntoView({block:'start',behavior:'smooth'})},[open]);

  return <div className={css.root}>
    <header className={css.header}>
      <div><h1>Edge Atlas</h1><p>Прематч и LIVE · исторический проход, ROI и покрытие по рынкам</p></div>
      <span className={css.context}>Исследование</span>
    </header>
    <div className={css.tabs} role="group" aria-label="Раздел Edge Atlas">
      {MODES.map(([key,label])=><button key={key} aria-pressed={mode===key} onClick={()=>{setMode(key);setFilters({});setOpen(null)}}>{label}</button>)}
    </div>
    {mode==='best'&&!!overview.data?.cards.length&&<section className={css.cards} aria-label="Лучшие направления">
      {overview.data.cards.map(c=><button key={c.id} onClick={()=>inspect(c.id)} className={css.card}>
        <span>{c.league} · {c.period} · {name(c.market)} · {name(c.side)}</span>
        <strong>{pct(c.hit_rate)}</strong><span>{name(c.family)} · {c.model} · {c.source}</span>
        <small>N {c.n} · ROI {pct(c.roi)} · 95% <Interval cell={c}/></small>
      </button>)}
    </section>}
    <section className={css.panel} aria-label="Фильтры">
      <div className={css.filters}>
        {FIELDS.map(([key,label])=>{
          const values=key==='league'&&mode==='ncaa'?['NCAA']:key==='family'&&families?families.split(','):options[key]||[];
          return <label key={key}>{label}<select aria-label={label} value={filters[key]||''} onChange={e=>update(key,e.target.value)}>
            <option value="">Все</option>{values.map(v=><option key={v} value={v}>{name(v)}</option>)}
          </select></label>;
        })}
        <label>Минимальный edge<select aria-label="Минимальный edge" value={edge} onChange={e=>{setEdge(e.target.value);setOpen(null)}}>{THRESHOLDS.map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Минимум матчей<select aria-label="Минимум матчей" value={minN} onChange={e=>{setMinN(e.target.value);setOpen(null)}}>{[0,20,50,100,200].map(v=><option key={v}>{v}</option>)}</select></label>
        {mode==='teams'&&<><label>Команда<select aria-label="Команда" value={filters.team||''} onChange={e=>update('team',e.target.value)}><option value="">Выберите команду</option>{Array.from(new Set((heat.data?.teams||[]).map(t=>t.team))).map(t=><option key={t}>{t}</option>)}</select></label>
          <label>Площадка<select value={filters.venue||''} onChange={e=>update('venue',e.target.value)}><option value="">Все</option><option value="HOME">Дома</option><option value="AWAY">В гостях</option></select></label>
          <label>Роль<select value={filters.team_role||''} onChange={e=>update('team_role',e.target.value)}><option value="">Все</option><option value="FAVORITE">Фаворит</option><option value="UNDERDOG">Андердог</option></select></label></>}
      </div>
    </section>
    <section className={css.panel} aria-label="Тепловая карта">
      <h2>Период и рынок</h2>
      {heat.failed?<p role="status">Снимок Edge Atlas недоступен.</p>:!heat.data?<p role="status">Загрузка…</p>:rows.length===0?<div>
        <p role="status">{mode==='teams'&&!filters.team?`Выберите команду. В каталоге ${heat.data.teams?.length||0} записей.`:'NO_DATA · для выбранных фильтров нет подтверждённых строк.'}</p>
        {!!heat.data.source_exclusions?.length&&<details><summary>Причины исключения по источникам</summary><ul>{heat.data.source_exclusions.map(x=><li key={x.reason}>{x.reason} · {x.rows}</li>)}</ul></details>}
        </div>:
        <div className={css.scroll}><table className={css.grid}><thead><tr><th>Рынок</th>{SIDES.map(s=><th key={s}>{name(s)}</th>)}</tr></thead><tbody>
          {rows.map(row=>{const [period,market]=row.split(':');return <tr key={row}><th scope="row">{period}<span>{name(market)}</span></th>
            {SIDES.map(side=>{const cells=heat.data?.cells.filter(c=>c.period===period&&c.market===market&&c.side===side)||[];
              return <td key={side}>{cells.length===0?<span className={css.empty}>—</span>:cells.map(c=><button key={c.id} className={css.heat} data-status={c.status}
                style={{backgroundColor:c.n>=20&&c.hit_rate!==null?`rgba(${c.hit_rate>=.5?'34,197,136':'231,110,87'},${Math.min(.47,.07+Math.abs(c.hit_rate-.5)*1.65)})`:undefined}}
                onClick={()=>inspect(c.id)}><strong>{pct(c.hit_rate)} <small>{wl(c)}</small></strong><span>{c.league} · {name(c.family)} · {c.model} · {c.source}</span><small>N {c.n}{c.venue?` · ${c.venue} · ${c.team_role}`:''}{c.n<50?` · ${c.status}`:''}</small></button>)}</td>;
            })}</tr>})}
        </tbody></table></div>}
    </section>
    <section className={open?css.panel:css.anchor} id="atlas-lab" aria-label="Edge Lab">
      {open&&<><div className={css.labHeading}><div><h2>Edge Lab</h2>{detail.data&&<p>{detail.data.league} · {detail.data.model} · {detail.data.period} {name(detail.data.market)} {name(detail.data.side)} · {detail.data.source}</p>}</div><button onClick={()=>setOpen(null)}>Закрыть</button></div>
        {detail.failed?<p role="status">Ячейка недоступна.</p>:detail.data&&<>
          <div className={css.tabs}><button aria-pressed={kind==='threshold'} onClick={()=>{setKind('threshold');setOffset(0)}}>Пороги</button><button aria-pressed={kind==='interval'} onClick={()=>{setKind('interval');setOffset(0)}}>Интервалы</button></div>
          <div className={css.chart} aria-label="Проход по edge">{slices.map(s=><button key={s.edge_min} title={`N ${s.n}, проход ${pct(s.hit_rate)}, ROI ${pct(s.roi)}`} aria-pressed={s.edge_min===detailEdge} onClick={()=>{setDetailEdge(s.edge_min);setOffset(0)}}><i style={{height:s.hit_rate===null?'0':`${100*s.hit_rate}%`}}/><small>{num(s.edge_min)}</small></button>)}</div>
          {selected&&<p>Edge {num(selected.edge_min)}{selected.edge_max!==null?`–${num(selected.edge_max)}`:'+'} · N {selected.n} · {wl(selected)} · проход {pct(selected.hit_rate)} · ROI {pct(selected.roi)} · 95% <Interval cell={selected}/></p>}
          <div className={css.scroll}><table className={css.matches}><thead><tr>{['Матч','Старт МСК','Линия','Цена','Прогноз','Edge','Котировка МСК','Расчёт МСК','Факт','Исход'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
            {(games.data?.items||[]).map(g=><tr key={g.game_id}><td>{g.home_team&&g.away_team?`${g.home_team} — ${g.away_team}`:g.game_id}</td><td>{time(g.tip_at)}</td><td>{num(g.line)}</td><td>{num(g.price)}</td><td>{num(g.forecast)}</td><td>{num(g.edge)}</td><td>{time(g.quote_at)}</td><td>{time(g.calculated_at)}</td><td>{num(g.fact)}</td><td>{g.result}</td></tr>)}
          </tbody></table></div>
          {games.data?.items.length===0&&<p role="status">NO_DATA · матчей в выбранном срезе нет.</p>}
          <div className={css.pagination}>{offset>0&&<button onClick={()=>setOffset(Math.max(0,offset-40))}>Назад</button>}{games.data?.next_offset!=null&&<button onClick={()=>setOffset(games.data?.next_offset||0)}>Дальше</button>}</div>
          {!!detail.data.exclusions?.length&&<details><summary>Исключения в источнике</summary><ul>{detail.data.exclusions.map((e,i)=><li key={`${e.reason}-${i}`}>{e.reason} · {e.rows}</li>)}</ul></details>}
        </>}</>}
    </section>
  </div>;
}
