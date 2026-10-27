"use client";
import {useState} from 'react';
import {useRead} from './MatchCenter';
import {useLocale} from './Per100Shell';
import './MatchPreview.css';

type Chart={labels:string[];series:Array<{name:string;values:Array<number|null>}>;title?:string;caption?:string};
type Section={key:string;title:string;text?:string[];columns?:string[];rows?:Array<Array<string|number|null>>;chart?:Chart;tone?:string};
export type PreviewDocument={schema:string;title:string;subtitle:string;authored_at:string;as_of:string;decision:string;summary:string[];glossary:Array<[string,string]>;sections:Section[]};
type PreviewResponse={available:boolean;preview:PreviewDocument|null;stale_reasons:string[];started?:boolean;entry_conditions_active?:boolean;access_required?:boolean;trial_expired?:boolean;timings?:{authored_at?:string|null;model_calculated_at?:string|null;market_captured_at?:string|null}};
const known=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const value=(v:unknown)=>known(v)?v.toFixed(1):'—';

// Visualize saved numeric cells only. Text conditions never become predictions.
export function previewModelCharts(document:PreviewDocument):Chart[]{
 const section=document.sections.find(s=>s.key==='models');
 const rows=(section?.rows||[]).filter(row=>['M1','M2','M4'].includes(String(row[0])));
 if(!rows.length)return [];
 const labels=rows.map(row=>String(row[0]));
 return [{labels,series:[1,2].map(i=>({name:section?.columns?.[i]||'—',values:rows.map(row=>known(row[i])?row[i] as number:null)}))},
  {labels,series:[{name:section?.columns?.[3]||'Total',values:rows.map(row=>known(row[3])?row[3] as number:null)}]}];
}
function periodChart(section:Section):Chart|null{
 if(section.key!=='periods'||!section.rows?.length)return null;
 return {labels:section.rows.map(row=>String(row[0]??'—')),series:[1,2,3].map(i=>({name:section.columns?.[i]||'—',values:section.rows!.map(row=>known(row[i])?row[i] as number:null)}))};
}
export function PreviewContent({data}:{data:PreviewResponse}){
 const {t,lang}=useLocale();const [view,setView]=useState('brief');const p=data.preview;
 const time=(raw:string|null|undefined)=>{if(!raw)return '—';const d=new Date(raw);return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat(lang==='ru'?'ru-RU':'en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Europe/Moscow'}).format(d)+' '+t('МСК','MSK')};
 if(!data.available||!p)return <section className="content-panel"><h2>{t('Разбор матча','Match preview')}</h2>{data.access_required?<><p>{data.trial_expired?t('Пробный доступ завершён.','Your trial has ended.'):t('Войдите в аккаунт, чтобы прочитать разбор. После регистрации доступно 7 дней.','Sign in to read the preview. Registration includes 7 days of access.')}</p><a className="btn" href="/account">{t('Личный кабинет','Account')}</a></>:<p>{t('Редакторский разбор пока не опубликован.','The editorial preview has not been published yet.')}</p>}</section>;
 const shown=view==='full'?p.sections:p.sections.filter(s=>['verdict','markets','periods','live'].includes(s.key));
 const charts=previewModelCharts(p);
 return <section className="match-preview" data-testid="match-preview" data-preview-view={view}>
  <header className="preview-heading"><div><h2>{p.title}</h2><p>{p.subtitle}</p></div>
   <div className="choice-group preview-layout" role="group" aria-label={t('Формат разбора','Preview format')}>{[['brief',t('Кратко','Brief')],['full',t('Подробно','Full')]].map(([key,label])=><button key={key} type="button" aria-pressed={view===key} className={view===key?'active':''} onClick={()=>setView(key)}>{label}</button>)}</div>
  </header>
  <dl className="preview-meta">
   {[[t('Разбор подготовлен','Preview written'),data.timings?.authored_at||p.authored_at],
     [t('Расчёт в разборе','Model calculation used'),data.timings?.model_calculated_at],
     [t('Линия обновлена','Latest line capture'),data.timings?.market_captured_at]].map(([label,stamp])=><div key={label}><dt>{label}</dt><dd><time dateTime={stamp||undefined}>{time(stamp)}</time></dd></div>)}
  </dl>
  <article className="preview-verdict"><strong className="preview-decision">{p.decision}</strong><div className="preview-copy">{p.summary.map((text,i)=><p key={i}>{text}</p>)}</div></article>
  {!!charts.length&&<div className="preview-overview" aria-label={t('Сохранённые оценки моделей','Saved model projections')}>{charts.map((chart,i)=><PreviewChart key={i} chart={{...chart,title:i===0?t('Очки команд по моделям','Team points by model'):t('Тотал по моделям','Total by model'),caption:t('Сохранённые расчёты, очки.','Saved calculations, points.')}}/>)}</div>}
  <details className="preview-glossary"><summary>{t('Короткий словарь: как читать разбор','Glossary: how to read the preview')}</summary><dl>{p.glossary.map(([term,meaning])=><div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl></details>
  {shown.map((s,index)=>{const chart=s.chart||periodChart(s);return <article className={'preview-section '+(s.tone||'')} key={s.key} data-preview-section={s.key}>
   <h3><span className="preview-section-number" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>{s.title}</h3>
   {!!s.text?.length&&<div className="preview-copy">{s.text.map((text,i)=><p key={i}>{text}</p>)}</div>}
   {chart&&<PreviewChart chart={{...chart,caption:chart.caption||(s.key==='periods'?t('Сохранённые оценки по периодам, очки. Четверть и половина имеют разную длительность.','Saved period projections, points. Quarters and halves have different durations.'):t('Описательная история, очки за отрезок. Длительности отрезков могут различаться.','Descriptive history, points per segment. Segment durations may differ.'))}}/>}
   {s.columns&&<div className="table-scroll"><table><thead><tr>{s.columns.map((c,i)=><th key={i}>{c}</th>)}</tr></thead><tbody>{s.rows?.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v??'—'}</td>)}</tr>)}</tbody></table></div>}
  </article>})}
  <details className="preview-method"><summary>{t('Источники и правила отображения','Sources and display rules')}</summary><p>{t('Запас к линии выражен в очках. Вероятности, доходность и размер ставки не рассчитаны. Live-условия относятся к сохранённым сценариям и требуют проверки текущего счёта, времени и состава.','The line gap is expressed in points. Probabilities, returns and stake sizes are not calculated. Live conditions are saved scenarios and require checking the current score, clock and lineup.')}</p><p>{t('Срез данных','Data as of')}: {time(p.as_of)}</p></details>
 </section>;
}
function PreviewChart({chart}:{chart:Chart}){
 const values=chart.series.flatMap(s=>s.values).filter(known),max=Math.max(1,...values.map(Math.abs));
 const description=chart.labels.map((label,j)=>label+': '+chart.series.map(s=>s.name+' '+value(s.values[j])).join(', ')).join('; ');
 return <figure className="preview-chart">{chart.title&&<h3>{chart.title}</h3>}<div className="preview-chart-legend">{chart.series.map((s,i)=><span key={i}><i className={'chart-key series-'+i%3}/>{s.name}</span>)}</div>
  <div className="preview-chart-list" role="img" aria-label={description}>{chart.labels.map((label,j)=><div className="preview-chart-row" key={j}><strong className="preview-chart-label">{label}</strong><div className="preview-chart-tracks">{chart.series.map((s,i)=>{const v=s.values[j];return <div className="preview-chart-track" key={i}><span className="preview-track-bg"><i className={'preview-bar series-'+i%3} style={{width:known(v)?String(Math.abs(v)/max*100)+'%':'0%'}}/></span><b>{value(v)}</b></div>})}</div></div>)}</div>
  {chart.caption&&<figcaption>{chart.caption}</figcaption>}
 </figure>;
}
export function MatchPreview({base}:{base:string}){
 const {t}=useLocale();const read=useRead<PreviewResponse>(base+'/preview',30000);
 return read.error?<p role="alert">{t('Разбор временно недоступен.','The preview is temporarily unavailable.')}</p>:!read.data?<p role="status">{t('Загрузка разбора…','Loading preview…')}</p>:<PreviewContent data={read.data}/>;
}
