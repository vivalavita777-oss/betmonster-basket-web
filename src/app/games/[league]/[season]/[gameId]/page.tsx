import {Game} from '@/components/per100/Game';
export default async function Page({params,searchParams}:{params:Promise<{league:string;season:string;gameId:string}>;searchParams:Promise<{tab?:string}>}){const {league,season,gameId}=await params;const query=await searchParams;return <Game league={league} season={season} gameId={gameId} initialTab={query?.tab==='preview'?'preview':'roster'}/>}
