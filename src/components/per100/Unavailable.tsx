"use client";
import Link from 'next/link';
import {useLocale} from './Per100Shell';
export function Unavailable({name}:{name:string}){const {t}=useLocale();return <div className="hero" style={{display:'block',maxWidth:800}}><span className="eyebrow">PER100 / {name}</span><h1>{t('Скоро','Coming soon')}</h1><p>{t('Раздел предусмотрен в архитектуре. Подтверждённое публичное покрытие пока не опубликовано.','This section is planned. Verified public coverage is not published yet.')}</p><Link className="btn primary" href="/leagues/euroleague/2027">EuroLeague →</Link></div>}
