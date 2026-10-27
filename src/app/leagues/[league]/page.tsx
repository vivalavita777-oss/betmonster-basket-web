import {LeagueDirectory} from '@/components/per100/LeagueDirectory';
import {Unavailable} from '@/components/per100/Unavailable';
import {Schedule} from '@/components/per100/Schedule';
export default async function Page({params,searchParams}:{params:Promise<{league:string}>;searchParams:Promise<{view?:string;season?:string;team?:string;player?:string}>}){
 const {league}=await params;
 const slug=league==='acb'?'acb-liga':league;const q=await searchParams;
 if(['euroleague','nba','acb-liga','nbl'].includes(slug)&&(q.view==='teams'||q.view==='players'))return <LeagueDirectory league={slug} view={q.view} season={q.season} team={q.team} player={q.player}/>;
 return ['euroleague','nba','acb-liga','nbl'].includes(slug)
  ?<Schedule key={slug} initialLeague={slug} leaguePage/>
  :<Unavailable name={league}/>;
}
