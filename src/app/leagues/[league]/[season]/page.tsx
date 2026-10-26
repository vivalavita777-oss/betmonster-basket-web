import {Schedule} from '@/components/per100/Schedule';
import {Unavailable} from '@/components/per100/Unavailable';
export default async function Page({params}:{params:Promise<{league:string;season:string}>}){
 const {league,season}=await params;
 const slug=league==='acb'?'acb-liga':league;
 return ['euroleague','nba','acb-liga','nbl'].includes(slug)
  ?<Schedule key={`${slug}:${season}`} initialLeague={slug} initialSeason={season} leaguePage/>
  :<Unavailable name={league}/>;
}
