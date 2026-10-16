import {Game} from '@/components/per100/Game';
export default async function Page({params}:{params:Promise<{league:string;season:string;gameId:string}>}){const {league,season,gameId}=await params;return <Game league={league} season={season} gameId={gameId}/>}
