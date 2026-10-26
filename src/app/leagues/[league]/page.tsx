import {Unavailable} from '@/components/per100/Unavailable';
import {Schedule} from '@/components/per100/Schedule';
export default async function Page({params}:{params:Promise<{league:string}>}){
 const {league}=await params;
 const slug=league==='acb'?'acb-liga':league;
 return ['euroleague','nba','acb-liga','nbl'].includes(slug)
  ?<Schedule key={slug} initialLeague={slug} leaguePage/>
  :<Unavailable name={league}/>;
}
