import {Unavailable} from '@/components/per100/Unavailable';
export default async function Page({params}:{params:Promise<{league:string}>}){const {league}=await params;return <Unavailable name={league}/>}
