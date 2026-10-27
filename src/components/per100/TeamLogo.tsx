"use client";
import assets from '@/lib/per100/team-logos.json';
const key=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function TeamLogo({team,league='',size=32}:{team:string;league?:string;size?:number}){
 const match=assets.find(a=>a.league===league&&a.aliases.some(n=>key(n)===key(team)))||assets.find(a=>a.aliases.some(n=>key(n)===key(team)));
 return match&&'path' in match?<img className="team-logo" src={match.path} width={size} height={size} alt="" loading="lazy" onError={e=>{e.currentTarget.style.visibility='hidden'}}/>:<span className="team-logo team-initial" style={{width:size,height:size}} aria-hidden="true">{team.slice(0,2)}</span>;
}
