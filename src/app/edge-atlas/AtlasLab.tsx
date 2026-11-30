import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { address, Band, calculationBasis, Cell, cellLabel, Filter, interval, label, Lab, num, pct, time, useAtlas } from './atlasData';
import css from './edgeAtlas.module.css';

export type OpenCell = { cell: Cell; context: Filter; low: number };
type Cut = {kind: 'threshold' | 'interval'; low: number};

function cutLabel(row: Band, kind: Cut['kind']) {
  if(kind === 'threshold') return `≥ ${num(row.low)}`;
  return `[${num(row.low)}; ${row.high === null ? '∞' : num(row.high)})`;
}

function CutTable({ title, kind, rows, selected, onSelect }: {
  title: string; kind: Cut['kind']; rows: Band[]; selected: Cut; onSelect: (cut: Cut) => void;
}) {
  return <section className={css.detailBox}>
    <h3>{title}</h3>
    <div className={css.cutScroll}><table className={css.cuts}>
      <thead><tr><th>Отбор</th><th>N</th><th>Проход</th><th>ROI</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.low} data-selected={selected.kind === kind && selected.low === row.low}>
        <td><button type="button" aria-pressed={selected.kind === kind && selected.low === row.low}
          onClick={()=>onSelect({kind,low:row.low})}>{cutLabel(row,kind)}</button></td>
        <td>{num(row.n)}</td><td>{pct(row.hit_rate)}</td><td>{pct(row.roi)}</td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}

export function AtlasLab({selection, onClose}: {selection: OpenCell; onClose: ()=>void}) {
  const {cell, context} = selection;
  const [cut,setCut] = useState<Cut>({kind:'threshold',low:selection.low});
  const [offset,setOffset] = useState(0);
  const isMovement=context.tab==='movement';
  const control=context.family==='MARKET_CONTROL';
  const heading = useRef<HTMLElement>(null);
  const load=useAtlas<Lab>(address('/lab',{...context,axis:cell.axis,market:cell.market,side:cell.side,...cut,offset}));
  const data=load?.data;
  const sample=data?.cell;
  const cutName=isMovement?'Δ линии':'Edge';
  const suffix=[context.league,context.season,label(context.family),context.model,label(context.source),label(context.cohort),
    context.checkpoint && label(context.checkpoint),sample?.scopes.map(label).join(' · ')].filter(Boolean).join(' · ');
  useEffect(()=>{heading.current?.scrollIntoView({block:'start',behavior:'smooth'})},[]);
  function choose(choice: Cut) {setCut(choice);setOffset(0)}
  return <section className={css.panel} ref={heading} aria-label="Edge Lab">
    <div className={css.panelHead}>
      <div><h2>Edge Lab · {cell.axis} {cellLabel(cell,context.tab==='teams')}</h2><p>{suffix}</p>
        {calculationBasis(context)&&<p>{calculationBasis(context)}</p>}</div>
      <button type="button" className={css.action} onClick={onClose}>Закрыть</button>
    </div>
    {load?.failed ? <p role="status">Не удалось загрузить выборку.</p> : !data || !sample ? <p role="status">Загрузка матчей…</p> : <>
      <div className={css.facts}>
        <dl><dt>Матчи</dt><dd data-testid="lab-n">{num(sample.n)}</dd></dl>
        <dl><dt>W / L / Push</dt><dd>{sample.wins} / {sample.losses} / {sample.push}</dd>
          {(sample.half_wins > 0 || sample.half_losses > 0)&&<small>½ W / ½ L · {sample.half_wins} / {sample.half_losses}</small>}</dl>
        <dl><dt>Проход</dt><dd data-testid="lab-hit">{pct(sample.hit_rate)}</dd><small>Wilson 95% · {interval(sample)}</small></dl>
        <dl><dt>Коэффициент</dt><dd>{num(sample.avg_odds)}</dd><small>Цена по {sample.priced_n} матчам</small></dl>
        <dl><dt>ROI</dt><dd data-testid="lab-roi">{pct(sample.roi)}</dd></dl>
        {!control&&<dl><dt>{cutName} · среднее / медиана</dt><dd>{num(sample.mean_edge)} / {num(sample.median_edge)}</dd></dl>}
      </div>
      {!control&&<>
        <div className={css.chart} aria-label={`Проход в зависимости от ${cutName}`}>
          {(cut.kind==='threshold'?data.thresholds:data.intervals).map(row=><button type="button" key={row.low}
            className={css.bar} onClick={()=>choose({kind:cut.kind,low:row.low})} aria-pressed={cut.low===row.low}
            title={`${cutLabel(row,cut.kind)} · N ${row.n} · ${pct(row.hit_rate)}`}>
            <i style={{height:`${(row.hit_rate??0)*100}%`}} /><span>{num(row.low)}</span>
          </button>)}
        </div>
        <div className={css.detailTables}>
          <CutTable title="Накопительные пороги" kind="threshold" rows={data.thresholds} selected={cut} onSelect={choose} />
          <CutTable title="Непересекающиеся интервалы" kind="interval" rows={data.intervals} selected={cut} onSelect={choose} />
        </div>
      </>}
      <h3 className={css.matchTitle}>Матчи · {control ? 'контрольная выборка' : cutLabel(
        (cut.kind==='threshold'?data.thresholds:data.intervals).find(r=>r.low===cut.low) ??
        {...sample,low:cut.low,high:null},cut.kind)} · N {sample.n}</h3>
      {data.matches.length===0 ? <p role="status">В этом срезе нет матчей.</p> :
        <div className={css.scroll}><table className={css.matches}>
          <thead><tr>{['Дата МСК','Матч','Линия',...(isMovement?['База',cutName]:control?[]:['Прогноз',cutName]),
            'Коэффициент','Факт','Исход','Расчёт МСК','Котировка МСК'].map(text=><th key={text} scope="col">{text}</th>)}</tr></thead>
          <tbody>{data.matches.map(match=>{
            const title=match.home_team && match.away_team ? `${match.home_team} — ${match.away_team}` : match.game_id;
            const link=/^\d+$/.test(match.game_id) && !match.league.startsWith('Japan');
            return <tr key={match.game_id} data-game-id={match.game_id}>
              <td>{time(match.tip_at)}</td>
              <td>{link?<Link href={`/match/${encodeURIComponent(match.game_id)}`}>{title}</Link>:title}
                <small className={css.gameId} title={match.model_version || undefined}>{match.game_id}
                  {match.team_venue && ` · ${label(match.team_venue)}`}
                  {match.timing_quality?.endsWith('_AFTER_TIP') && ` · ${label(match.timing_quality)}`}</small></td>
              <td>{num(match.line)}</td>
              {isMovement?<><td title={time(match.anchor_at)}>{num(match.anchor_line)}</td><td>{num(match.movement_delta)}</td></> :
                !control&&<><td>{num(match.forecast)}</td><td>{num(match.edge)}</td></>}
              <td>{num(match.price)}</td><td>{num(match.fact)}</td><td>{match.result ? label(match.result) : '—'}</td>
              <td>{time(match.calculated_at)}</td><td>{time(match.quote_at)}</td>
            </tr>;
          })}</tbody>
        </table></div>}
      <div className={css.pagination}>
        {offset>0&&<button type="button" className={css.action} onClick={()=>setOffset(Math.max(0,offset-30))}>Назад</button>}
        {data.next_offset!==null&&<button type="button" className={css.action} onClick={()=>setOffset(data.next_offset!)}>Дальше</button>}
      </div>
    </>}
  </section>;
}
