"use client";
import {createContext,useContext,useEffect,useState,ReactNode} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import concept from '@/lib/per100/concept.json';

type Locale='ru'|'en';
const LocaleContext=createContext<{lang:Locale;t:(ru:string,en:string)=>string}>({lang:'ru',t:(ru)=>ru});
export const useLocale=()=>useContext(LocaleContext);
export const destinations:Record<string,string>={home:'/',schedule:'/schedule',el:'/leagues/euroleague/2027',nba:'/leagues/nba',acb:'/leagues/acb',nbl:'/leagues/nbl',seria:'/leagues/serie-a',bbl:'/leagues/bbl',models:'/models',research:'/research'};
const nav=['home','schedule','nba','el','acb','nbl','seria','bbl','models','research'];
export function Per100Shell({children}:{children:ReactNode}){
 const [lang,setLang]=useState<Locale>('ru'); const pathname=usePathname(); const router=useRouter();
 useEffect(()=>{const q=new URLSearchParams(location.search).get('lang'); const saved=localStorage.getItem('per100-language');setLang(q==='en'||q==='ru'?q:saved==='en'?'en':'ru')},[]);
 useEffect(()=>{document.documentElement.lang=lang;localStorage.setItem('per100-language',lang)},[lang]);
 const copy=concept.copy[lang] as Record<string,string>;
 const pageLeague=({euroleague:'EuroLeague','acb-liga':'ACB Liga',nbl:'NBL',nba:'NBA'} as Record<string,string>)[pathname.split('/')[2]]||'Basketball';
 return <LocaleContext.Provider value={{lang,t:(ru,en)=>lang==='ru'?ru:en}}><div className="per100">
 <div className="top"><div className="wrap toprow"><a className="logo" href="/"><span className="logomark">P</span><span className="logotxt">PER<span>100</span></span></a><nav className="nav" aria-label={lang==='ru'?'Навигация':'Navigation'}>{nav.map(k=><button key={k} className={(destinations[k]===pathname||(k==='el'&&pathname.includes('euroleague')))?'active':''} onClick={()=>router.push(destinations[k])}>{copy[k]}</button>)}</nav><div className="right"><select className="lang" aria-label="Language" value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="ru">RU</option><option value="en">EN</option></select><button className="ghost" onClick={()=>router.push('/models')}>{copy.signin}</button></div></div></div>
 <div className="demo-ribbon">{pathname==='/'?<span dangerouslySetInnerHTML={{__html:copy.demo}}/>:<span>{lang==='ru'?`Проверяемые данные · ${pageLeague} · качество и AS-OF для каждой выборки`:`Verifiable data · ${pageLeague} · quality and AS-OF for every sample`}</span>}</div>
 <main className="wrap main">{children}</main><footer className="footer"><div className="wrap"><span>© 2026 PER100 · Basketball intelligence at possession level</span><span>{pathname==='/'?copy.foot:'Official BX · Canonical PBP · Published Game Flow V2'}</span></div></footer>
 </div></LocaleContext.Provider>
}
