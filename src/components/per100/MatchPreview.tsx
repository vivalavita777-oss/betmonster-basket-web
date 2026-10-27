"use client";
import {useState} from 'react';
import {useRead} from './MatchCenter';
import './MatchPreview.css';
type Section={key:string;title:string;text?:string[];columns?:string[];rows?:Array<Array<string|number|null>>;chart?:{labels:string[];series:Array<{name:string;values:number[]}>};tone?:string};
export type PreviewDocument={schema:string;title:string;subtitle:string;authored_at:string;as_of:string;decision:string;summary:string[];glossary:Array<[string,string]>;sections:Section[]};
type PreviewResponse={available:boolean;preview:PreviewDocument|null;stale_reasons:string[];started?:boolean;entry_conditions_active?:boolean;access_required?:boolean;trial_expired?:boolean};
export function PreviewContent({data}:{data:PreviewResponse}){
 const [view,setView]=useState('brief');const p=data.preview;
 if(!data.available||!p)return <section className="content-panel"><h2>Разбор матча</h2>{data.access_required?<><p>{data.trial_expired?'Пробный доступ завершён.':'Войдите в аккаунт, чтобы прочитать разбор. После регистрации доступно 7 дней.'}</p><a className="btn" href="/account">Личный кабинет</a></>:<p>Редакторский разбор пока не опубликован.</p>}</section>;
 const shown=view==='full'?p.sections:p.sections.filter(s=>['verdict','markets','periods','live'].includes(s.key));
 return <section className="match-preview" data-testid="match-preview">
 <div className="preview-heading"><span className="eyebrow">РАЗБОР МАТЧА</span><h2>{p.title}</h2><p>{p.subtitle}</p><div className="preview-meta">Срез данных: {new Date(p.as_of).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})} МСК · Опубликовано: {new Date(p.authored_at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})} МСК</div></div>
 <details className="preview-glossary"><summary>Короткий словарь: как читать разбор</summary><dl>{p.glossary.map(([term,meaning])=><div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl></details>
 {data.started&&<p className="preview-warning" role="status">Матч уже начался. Это сохранённый предматчевый разбор. Условия входа не являются текущими live-сигналами.</p>}
 {!!data.stale_reasons.length&&<p className="preview-warning" role="status">Требуется обновление разбора: {data.stale_reasons.join('; ')}. Числа ниже относятся к указанному срезу; условия входа приостановлены.</p>}
 <article className="preview-verdict"><span className="tag">{p.decision}</span>{p.summary.map((text,i)=><p key={i}>{text}</p>)}</article>
 <div className="choice-group preview-layout" role="group" aria-label="Формат разбора">{[['brief','Кратко'],['full','Подробно']].map(([key,label])=><button key={key} aria-pressed={view===key} className={view===key?'active':''} onClick={()=>setView(key)}>{label}</button>)}</div>
 {shown.map(s=><article className={'preview-section '+(s.tone||'')} key={s.key}><h3>{s.title}</h3>{s.text?.map((text,i)=><p key={i}>{text}</p>)}{s.chart&&<PreviewChart chart={s.chart}/>}{s.columns&&<div className="table-scroll"><table><thead><tr>{s.columns.map((c,i)=><th key={i}>{c}</th>)}</tr></thead><tbody>{s.rows?.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v??'—'}</td>)}</tr>)}</tbody></table></div>}</article>)}
 <p className="compact-note">Запас к линии выражен в очках. Вероятности, доходность и размер ставки не рассчитаны. Live-условия требуют нового счёта, времени и состава на площадке.</p>
 </section>;
}
function PreviewChart({chart}:{chart:NonNullable<Section['chart']>}){
 const max=Math.max(1,...chart.series.flatMap(s=>s.values.filter(Number.isFinite)));
 return <figure className="preview-chart"><div className="preview-chart-legend">{chart.series.map((s,i)=><span key={i}><i className={'chart-key series-'+i}/>{s.name}</span>)}</div><div className="preview-chart-groups" role="img" aria-label={chart.labels.map((label,j)=>label+': '+chart.series.map(s=>s.name+' '+s.values[j].toFixed(1)).join(', ')).join('; ')}>{chart.labels.map((label,j)=><div className="preview-chart-group" key={j}><div className="preview-bars">{chart.series.map((s,i)=><div key={i} className={'preview-bar series-'+i} style={{height:`${Math.max(1,s.values[j]/max*115)}px`}}><b>{s.values[j].toFixed(1)}</b></div>)}</div><span>{label}</span></div>)}</div><figcaption>Описательная история, очки за отрезок. Длительности отрезков могут различаться.</figcaption></figure>;
}
export function MatchPreview({base}:{base:string}){
 const read=useRead<PreviewResponse>(base+'/preview',30000);
 return read.error?<p role="alert">Разбор временно недоступен.</p>:!read.data?<p role="status">Загрузка разбора…</p>:<PreviewContent data={read.data}/>;
}
