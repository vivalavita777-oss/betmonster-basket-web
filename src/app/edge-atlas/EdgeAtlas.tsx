'use client';

import { useState } from 'react';
import { AtlasLab, OpenCell } from './AtlasLab';
import { address, calculationBasis, Boards, Card, Catalog, Cell, cellLabel, COLS, EDGES, Filter, interval, label, Matrix, MatrixTab, Metric,
  MOVEMENT, num, pct, Tab, TABS, time, useAtlas, winsLosses } from './atlasData';
import css from './edgeAtlas.module.css';

const advanced = [
  ['model_version','Версия модели'],['scope','Расчёт исхода'],['timing_quality','Доступность по времени'],
  ['favorite_band','Коэффициент фаворита'],['favorite_side','Сторона фаворита'],['score_state','Состояние счёта'],
];

function Select({name, value, options, onChange, all, versions}: {
  name: string; value: string; options: (string | number)[]; onChange?: (value: string)=>void;
  all?: string; versions?: Record<string,number>;
}) {
  if (!options.length && all===undefined) return null;
  return <label className={css.control}>{name}
    <select aria-label={name} value={value} disabled={!onChange} onChange={event=>onChange?.(event.target.value)}>
      {all!==undefined&&<option value="">{all}</option>}
      {options.map(option=>{
        const key=String(option);
        const text=typeof option==='number'?num(option):label(key);
        const shown=versions&&text.length>22?`${text.slice(0,9)}…${key in versions?` · N ${versions[key]}`:''}`:text;
        return <option title={text} key={key} value={key}>{shown}</option>;
      })}
    </select>
  </label>;
}

function display(cell: Cell, metric: Metric) {
  return metric==='n'?num(cell.n):pct(cell[metric]);
}

function tone(cell: Cell, metric: Metric) {
  if(cell.n<20||cell.status==='BELOW_MINIMUM'||(metric!=='n'&&cell[metric]==null))return 'muted';
  if(metric==='n')return cell.n>=100?'strong':cell.n>=50?'mid':'low';
  const value=cell[metric]!;
  const distance=metric==='hit_rate'?value-.5:value;
  if(distance>=.1)return 'positive';
  if(distance>=0)return 'even';
  return distance<=-.08?'negative':'warm';
}

function Heatmap({matrix,metric,onOpen}: {matrix: Pick<Matrix,'context'|'cells'|'rows'>;metric: Metric;onOpen: (cell: Cell)=>void}) {
  const relative=matrix.context.tab==='teams';
  const cells=new Map(matrix.cells.map(cell=>[JSON.stringify([cell.axis,cell.market,cell.side]),cell]));
  return <div className={css.scroll}>
    <table className={css.heat} aria-label="Тепловая карта">
      <thead><tr><th scope="col">{relative&&!matrix.context.team?'Команда':'Период'}</th>
        {COLS.map(([market,side,heading,teamHeading])=><th key={market+side}
          className={css.heatHeading} scope="col">{relative?teamHeading:heading}</th>)}</tr></thead>
      <tbody>{matrix.rows.map(axis=><tr key={axis}><th scope="row">{axis==='REGULATION'?'FT (осн.)':axis}</th>
        {COLS.map(([market,side,heading,teamHeading])=>{
          const cell=cells.get(JSON.stringify([axis,market,side]));
          const title=`${axis} · ${relative?teamHeading:heading}`;
          if(!cell)return <td key={market+side}><span className={css.noData} title={`${title} · NO_DATA`}>—</span></td>;
          return <td key={market+side}><button type="button" className={css.tile} data-tone={tone(cell,metric)}
            data-testid="matrix-cell" data-axis={axis} data-market={market} data-side={side} data-n={cell.n}
            aria-label={title} disabled={cell.status==='BELOW_MINIMUM'}
            title={`${title} · N ${cell.n} · W/L ${winsLosses(cell)} · Push ${cell.push} · ${cell.scopes.map(label).join(', ')}`}
            onClick={()=>onOpen(cell)}>
            <strong>{display(cell,metric)}</strong><small>{winsLosses(cell)} · N {num(cell.n)}</small>
          </button></td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

function Summary({cards,onOpen}: {cards?: Card[];onOpen: (value: OpenCell)=>void}) {
  return <section className={css.panel} aria-label="Лучшие направления">
    <div className={css.panelHead}><div><h2>Лучшие направления</h2>
      <p>От 50 матчей · сортировка по нижней границе Wilson 95%</p></div></div>
    {!cards ? <p role="status">Загрузка рейтинга…</p> : cards.length===0 ? <p>В этом сезоне нет направлений с 50 матчами.</p> :
      <div className={css.cards}>{cards.map(card=><button type="button" className={css.card} key={card.id}
        onClick={()=>onOpen({cell:card,context:card.context,low:card.cut})}>
        <span>{card.axis} · {cellLabel(card)} · {card.context.model}</span>
        <strong>{pct(card.hit_rate)}</strong>
        <span>{label(card.context.family)} · {label(card.context.source)}{card.cut>0&&
          ` · ${card.context.tab==='movement'?'|Δ|':'Edge'} ≥ ${num(card.cut)}`}</span>
        <small>W/L {winsLosses(card)} · N {card.n} · ROI {pct(card.roi)}</small>
        <small>Wilson 95% · {interval(card)}</small>
      </button>)}</div>}
  </section>;
}

function Coverage({data,matrix,league,season}: {data?: Catalog;matrix?: Matrix;league: string;season: string}) {
  const japan=league.startsWith('Japan');
  const key=league.replace('Japan ','');
  const scope=data?.coverage.japan.matches.filter(row=>row.league===key&&String(row.season)===season)||[];
  const completed=scope.reduce((n,row)=>n+row.n,0);
  const attempted=scope.filter(row=>row.attempted).reduce((n,row)=>n+row.n,0);
  const inventory=data?.coverage.dashboard_database?.[`${league}:${season}`]||
    (league==='NBA'&&season==='2027'?data?.coverage.nba_database?.cohorts:undefined);
  return <details className={css.coverage}><summary>Покрытие данных</summary>
    {data&&<p>В Redis один снимок сохранился в {data.coverage.redis.lists_length_one} из {data.coverage.redis.lists} списков.</p>}
    {japan&&<p>AiScore · завершено {num(completed)}, запросы по {num(attempted)}. Для части архива источник вернул HTTP 429.</p>}
    {inventory&&Object.entries(inventory).map(([cohort,v])=><p key={cohort}>{label(cohort)} · {v.finished} завершённых · PAST как CONF {v.fields.all1_past_research.n} · EXP {v.fields.calculation_exp.n} · CONF {v.fields.calculation_conf.n} · team_period {v.fields.team_period.n}
      {!!v.past_without_team&&` · PAST без team_period ${v.past_without_team}`}
      {v.fields.oddsportal.latest&&` · последняя игра с OddsPortal ${time(v.fields.oddsportal.latest)} МСК`}.</p>)}
    {!!matrix?.source_exclusions.length&&<ul>{matrix.source_exclusions.map(row=><li key={row.reason}>
      {row.reason} · {num(row.rows)} строк
    </li>)}</ul>}
  </details>;
}

const emptyContext: Filter={};
export function EdgeAtlas(){
  const catalog=useAtlas<Catalog>('/catalog');
  const [league,setLeague]=useState('NBA');
  const [season,setSeason]=useState('2027');
  const [tab,setTab]=useState<Tab>('overview');
  const [preferences,setPreferences]=useState<Partial<Record<MatrixTab,Filter>>>({});
  const [edge,setEdge]=useState('1.5');
  const [liveEdge,setLiveEdge]=useState('1.5');
  const [movement,setMovement]=useState('5');
  const [minimum,setMinimum]=useState('0');
  const [metric,setMetric]=useState<Metric>('hit_rate');
  const [focus,setFocus]=useState('ALL');
  const [selection,setSelection]=useState<OpenCell|null>(null);
  const leagues=Object.keys(catalog?.data?.leagues||{NBA:['2027']});
  const seasons=catalog?.data?.leagues[league]||['2027'];
  const filters=tab==='overview'?emptyContext:preferences[tab]||emptyContext;
  const control=tab==='live' && filters.family==='MARKET_CONTROL';
  const stored=tab==='prematch'||tab==='periods';
  const boardView=tab==='periods'?'TEAM_PERIOD':filters.board_view||'MATCH';
  const low=tab==='movement'?Number(movement):tab==='live'?control?0:Number(liveEdge):Number(edge);
  const matrix=useAtlas<Matrix>(stored||tab==='overview'?null:address('/matrix',{...filters,tab,league,season,edge:low,min_n:minimum}));
  const direct=useAtlas<Boards>(stored?address('/boards',{...filters,board_view:boardView,league,season,edge:low,min_n:minimum}):null);
  const ranking=useAtlas<{cards:Card[]}>(tab==='overview'?address('/ranking',{league,season,edge:Number(edge),saved:'true'}):null);
  const active=matrix?.data;
  const dashboard=direct?.data;
  const context=dashboard?.context||active?.context||filters;
  const options=dashboard?.choices||active?.choices||{};
  const isControl=control||context.family==='MARKET_CONTROL';
  const isMovement=tab==='movement';

  function filter(key: string,value: string){
    if(tab==='overview')return;
    setPreferences(previous=>({...previous,[tab]:{...context,[key]:value}}));
    setSelection(null);
  }
  function open(cell: Cell) {
    if(active) setSelection({cell,context:active.context,low:active.context.family==='MARKET_CONTROL'?0:low});
  }
  function changeTab(next:Tab) {setTab(next);setSelection(null)}
  const field=(key:string,name:string,all?:string)=>
    <Select key={key} name={name} value={context[key]||''} options={options[key]||[]}
      all={all} versions={key==='model_version'?active?.coverage?.by_version:undefined} onChange={value=>filter(key,value)} />;
  const currentLabel=TABS.find(([key])=>key===tab)?.[1];
  return <div className={css.root}>
    <header className={css.hero}>
      <div><p className={css.brand}>PER100 / EDGE ATLAS</p><h1>Лаборатория edge</h1>
        <p>Проход и ROI по историческим линиям с детализацией до матча.</p></div>
    </header>
    <div className={css.leagueBar}>
      <Select name="Лига" value={league} options={leagues} onChange={value=>{
        setLeague(value);
        const available=catalog?.data?.leagues[value]||[];
        setSeason(available.includes(season)?season:available[0]||'2027');
        setSelection(null);
      }} />
      <Select name="Сезон" value={season} options={seasons} onChange={value=>{setSeason(value);setSelection(null)}} />
    </div>
    <nav className={css.tabs} aria-label="Раздел Edge Atlas">
      {TABS.map(([key,title])=><button key={key} type="button" aria-pressed={tab===key} onClick={()=>changeTab(key)}>{title}</button>)}
    </nav>
    {tab==='overview'
      ? ranking?.failed ? <p role="status">Рейтинг недоступен.</p> : <Summary cards={ranking?.data?.cards} onOpen={setSelection}/>
      : <section aria-label="Аналитическая выборка" className={css.panel}>
        <div className={css.panelHead}><div><h2>{currentLabel}</h2>
          {tab==='live'&&<p>Контрольная точка и целевой период выбираются отдельно.</p>}
          {isMovement&&<p>Изменение полной линии относительно выбранной базы.</p>}
          {tab==='teams'&&<p>Фора и индивидуальные тоталы показаны со стороны команды в строке.</p>}
        </div></div>
        <div className={css.filters}>
          {tab!=='periods'&&field('family',tab==='live'?'LIVE-выборка':'Режим данных')}
          {tab==='prematch'&&field('board_view','Срез')}
          {stored&&boardView!=='MATCH'&&field('section','Периоды')}
          {tab==='prematch'&&boardView==='MATCH'&&<Select name="Модель первой карты" value={focus} options={['ALL','M1','M2','M4']} onChange={setFocus}/>}
          {tab==='prematch'&&boardView==='ROTATION'&&<Select name="Модель" value="Native Rotation" options={['Native Rotation']}/>}
          {!stored&&field('model','Модель')}
          {field('source','Источник котировок')}
          {field('cohort','Когорта')}
          {tab==='live'&&field('checkpoint','Контрольная точка')}
          {tab==='live'&&field('target_period','Целевой период','Все')}
          {isMovement&&field('movement_base','База сравнения')}
          {isMovement&&field('movement_mode','Режим движения')}
          {isMovement&&field('movement_direction','Направление','Оба')}
          {isMovement&&field('movement_phase','Игровой отрезок','Все')}
          {isMovement&&!!options.movement_point?.length&&field('movement_point','Игровое время','Все')}
          {(tab!=='live'||(!isControl&&context.family))&&<Select name={isMovement?'Минимум |Δ|':'Минимум edge'} value={String(low)}
            options={isMovement?MOVEMENT:EDGES} onChange={value=>{
              if(tab==='live')setLiveEdge(value);
              else if(isMovement)setMovement(value);else setEdge(value);
              setSelection(null);
            }} />}
          <Select name="Минимум матчей" value={minimum} options={[0,20,50,100,200]}
            onChange={value=>{setMinimum(value);setSelection(null)}}/>
          <label className={css.control}>Окраска<select value={metric} onChange={e=>setMetric(e.target.value as Metric)}>
            <option value="hit_rate">Проход</option><option value="roi">ROI</option><option value="n">Размер выборки</option>
          </select></label>
        </div>
        {tab==='teams'&&<div className={css.filters}>
          <Select name="Команда" value={context.team||''} options={active?.teams||[]} all="Все команды" onChange={value=>filter('team',value)} />
          {!context.team&&field('team_period','Период')}
          {field('venue','Площадка','Все')}
          {field('team_role','Роль команды','Все')}
        </div>}
        <details className={css.extra}><summary>Дополнительные фильтры</summary>
          <div className={css.filters}>{advanced.filter(([key])=>!stored||key!=='model_version').map(([key,title])=>field(key,title,
            ['favorite_band','favorite_side','score_state','timing_quality'].includes(key)?'Все':undefined))}</div>
        </details>
        {stored ? direct?.failed ? <p role="status">Снимок Edge Atlas недоступен.</p> : !dashboard ? <p role="status">Загрузка карт…</p> :
          <div className={css.boards}>
            <p className={css.sliceBasis}><span>{calculationBasis(context)}</span>
              {dashboard.saved_games!==null&&<span>В БД сохранено {num(dashboard.saved_games)} матчей</span>}
              <span>Все версии · в ячейках учитываются линия, направление и edge</span></p>
            {[...dashboard.boards].sort((a,b)=>Number(b.context.model===focus)-Number(a.context.model===focus)).map(board=>
              <section key={board.context.model} data-testid="saved-board" className={css.board} aria-label={board.context.model}>
                <div className={css.panelHead}><div><h3>{board.context.model}</h3>
                  <p>{num(board.coverage.eligible_games)} матчей с подтверждённой линией
                    {board.coverage.versions>0&&` · ${num(board.coverage.versions)} версий`}
                    {board.coverage.late_games>0&&` · после старта ${num(board.coverage.late_games)}`}</p>
                </div></div>
                {board.rows.length?<Heatmap matrix={board} metric={metric} onOpen={cell=>setSelection({cell,context:board.context,low})}/>:
                  <p role="status">Для этого среза нет сопоставимых прогнозов и линий.</p>}
              </section>)}
          </div> : matrix?.failed ? <p role="status">Снимок Edge Atlas недоступен.</p> : !active ? <p role="status">Загрузка карты…</p> :
          <>
            {active.coverage&&active.coverage.eligible_games>0&&<p className={css.sliceBasis}>
              {calculationBasis(context)&&<span>{calculationBasis(context)}</span>}
              <span>{num(active.coverage.eligible_games)} матчей до отбора по рынку, стороне и edge
              {active.coverage.latest&&` · последний ${time(active.coverage.latest)} МСК`}
              {active.coverage.versions>1&&` · по всем версиям ${num(active.coverage.all_versions_games)} матчей (${active.coverage.versions} версий)`}</span>
            </p>}
            {active.status==='NO_DATA'&&<p className={css.notice} role="status">NO_DATA · {
              tab==='live'&&context.family!=='MARKET_CONTROL'
                ? 'Нет пар с подтверждённой публикацией прогноза до котировки.'
                : 'Нет наблюдений для этой выборки и порога.'}</p>}
            {!!active.rows.length&&<Heatmap matrix={active} metric={metric} onOpen={open}/>}
            <div className={css.legend}><span><i data-color="gray" />N &lt; 20 · малая выборка</span>
              <span>N 20–49 · исследование</span><span>— · нет данных для показателя</span></div>
          </>}
      </section>}
    {selection&&<AtlasLab key={selection.cell.id} selection={selection} onClose={()=>setSelection(null)}/>}
    <Coverage data={catalog?.data} matrix={active} league={league} season={season}/>
  </div>;
}
