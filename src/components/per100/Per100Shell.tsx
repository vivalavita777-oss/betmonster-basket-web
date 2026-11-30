"use client";
import {createContext,useContext,useEffect,useState,useRef,ReactNode} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import concept from '@/lib/per100/concept.json';
import {AccountLink} from './Account';

type Locale='ru'|'en';
const LocaleContext=createContext<{lang:Locale;t:(ru:string,en:string)=>string}>({lang:'ru',t:(ru)=>ru});
export const useLocale=()=>useContext(LocaleContext);
export const destinations:Record<string,string>={home:'/',schedule:'/schedule',el:'/leagues/euroleague',nba:'/leagues/nba',acb:'/leagues/acb-liga',nbl:'/leagues/nbl',seria:'/leagues/serie-a',bbl:'/leagues/bbl',models:'/models',research:'/research',atlas:'/edge-atlas'};
const nav=['home','schedule','nba','el','acb','nbl','models','research','atlas'];
const leagueNav:Record<string,string>={nba:'nba',el:'euroleague',acb:'acb-liga',nbl:'nbl'};
export function Per100Shell({children}:{children:ReactNode}){
 const [lang,setLang]=useState<Locale>('ru');const [menu,setMenu]=useState('');const navRef=useRef<HTMLElement>(null); const pathname=usePathname(); const router=useRouter();
 useEffect(()=>{const q=new URLSearchParams(location.search).get('lang'); const saved=localStorage.getItem('per100-language');setLang(q==='en'||q==='ru'?q:saved==='en'?'en':'ru')},[]);
 useEffect(()=>{document.documentElement.lang=lang;localStorage.setItem('per100-language',lang)},[lang]);
 useEffect(()=>{setMenu('')},[pathname]);
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!navRef.current?.contains(e.target as Node))setMenu('')};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close)},[]);
 const copy=concept.copy[lang] as Record<string,string>;
 const pageLeague=pathname.split('/')[2]==='acb'?'acb-liga':pathname.split('/')[2];
 return <LocaleContext.Provider value={{lang,t:(ru,en)=>lang==='ru'?ru:en}}><div className="per100">
 <div className="top"><div className="wrap toprow"><a className="logo" href="/" aria-label="PER100"><img src="/icons/per100-logo.webp" alt="PER100" width="180" height="45" fetchPriority="high"/></a><nav ref={navRef} className="nav" aria-label={lang==='ru'?'Навигация':'Navigation'} onKeyDown={e=>{if(e.key==='Escape')setMenu('')}}>{nav.map(k=>leagueNav[k]?<div className="league-nav" key={k}><button className={leagueNav[k]===pageLeague?'active':''} aria-expanded={menu===k} aria-controls={'league-menu-'+k} onClick={()=>setMenu(menu===k?'':k)}>{copy[k]} <span aria-hidden="true">▾</span></button>{menu===k&&<div className="league-dropdown" id={'league-menu-'+k}>{[['',lang==='ru'?'Расписание':'Schedule'],['teams',lang==='ru'?'Команды':'Teams'],['players',lang==='ru'?'Игроки':'Players']].map(([view,label])=><a key={view} href={destinations[k]+(view?'?view='+view:'')} onClick={()=>setMenu('')}>{label}</a>)}</div>}</div>:<button key={k} className={destinations[k]===pathname?'active':''} onClick={()=>router.push(destinations[k])}>{k==='atlas'?'Edge Atlas':copy[k]}</button>)}</nav><div className="right"><select className="lang" aria-label="Language" value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="ru">RU</option><option value="en">EN</option></select><AccountLink/></div></div></div>
 <main className={pathname==='/edge-atlas'?'wrap main edgeAtlasPage':'wrap main'}>{children}</main><footer className="footer"><div className="wrap"><span>© 2026 PER100 · Basketball intelligence at possession level</span></div></footer>
 </div></LocaleContext.Provider>
}
