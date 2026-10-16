import {Schedule} from '@/components/per100/Schedule';
import {Unavailable} from '@/components/per100/Unavailable';
export default async function Page({params}:{params:Promise<{league:string;season:string}>}){const {league,season}=await params;return league==='euroleague'?<Schedule initialSeason={season} leaguePage/>:<Unavailable name={league}/>}
