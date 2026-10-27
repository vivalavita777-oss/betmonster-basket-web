import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {reviewForecast,reviewPick,reviewMarketGroups,playerSegmentTime,finalQuarters,DirectoryProfile} from '@/components/per100/MatchReview';
import type {PlayersData,M2ScenarioSeed,ModelsData,MarketQuote} from '@/lib/per100/types';
const team=(name:string)=>({team_name:name,regulation:48,players:Array.from({length:5},(_,i)=>({player_id:name+i,name:name+i,prior:48,precision:1,base_minutes:48,ortg:110,drtg:110,pace40:100}))});
const seed:M2ScenarioSeed={available:true,reason:null,source:'saved',generated_at:null,fingerprint:'x',basis:'saved',baseline:{home_pts:132,away_pts:132,total:264,spread:0,pace:100,home_off:110,away_off:110,home_def:110,away_def:110},calibration:{baseline:110,hca:0,pace_min:80,pace_max:120,pace_home_w:.5,pace_away_w:.5,home_adj:0,away_adj:0},teams:{home:team('h'),away:team('a')}};
const stint=(players:string[],pf:number,pa:number,poss:number,seconds:number)=>({game_id:'prior',players,seconds,points_for:pf,points_against:pa,off_possessions:poss,def_possessions:poss,quality:'D',metric_quality:{},reason_codes:[]});
const data=()=>({m2_scenario:structuredClone(seed),teams:Object.fromEntries(['home','away'].map(s=>[s,{lineup_history:{regulation:48,stints:[stint(['star'],60,50,50,1440),stint(['bench'],40,60,50,1440)],excluded_games:[]}}]))} as unknown as PlayersData);
const q=(side:string,line:number|null,odds:number|null)=>({period:'FT',market:'total',side,line,odds,source:'saved',bookmaker:'book'} as MarketQuote);
describe('live match calculations use only supplied API values',()=>{
 it('filters jointly absent players once and keeps the common-pace arithmetic reproducible',()=>{const d=data(),r=reviewForecast(d,{home:['star'],away:[]},'history',undefined,true)!;expect(r.home_pts).toBeCloseTo(80);expect(r.away_pts).toBeCloseTo(110);expect(r.total).toBeCloseTo(190);expect(r.spread).toBeCloseTo(-30);});
 it('propagates missing possession counts instead of substituting a metric',()=>{const d=data();d.teams.home.lineup_history!.stints[0].def_possessions=null;expect(reviewForecast(d,{home:[],away:[]},'history',undefined,false)).toBeNull();});
 it('reproduces a saved M2 baseline and blocks a mismatched seed',()=>{const d=data();expect(reviewForecast(d,{home:[],away:[]},'m2',undefined,false)?.total).toBeCloseTo(264);d.m2_scenario!.baseline.home_pts=999;expect(reviewForecast(d,{home:[],away:[]},'m2',undefined,false)).toBeNull();});
 it('does not pass a manually changed roster off as a recalculated M4',()=>{const models={variants:[{stage:'EXPECTED',models:{m4:{home:100,away:110}}}]} as unknown as ModelsData;expect(reviewForecast(data(),{home:[],away:[]},'m4',models,false)?.total).toBe(210);expect(reviewForecast(data(),{home:['star'],away:[]},'m4',models,true)).toBeNull();});
 it('does not invent a pick without an actual line, price, or positive point gap',()=>{expect(reviewPick(99,[q('OVER',100,1.9),q('UNDER',100,1.9)])?.side).toBe('UNDER');expect(reviewPick(100,[q('OVER',100,1.9)])).toBeNull();expect(reviewPick(101,[q('OVER',100,null)])).toBeNull();expect(reviewPick(null,[q('UNDER',100,1.9)])).toBeNull();expect(reviewPick(-9.5,[q('HOME',3.5,1.9),q('AWAY',-3.5,1.9)],true)?.gap).toBe(6);});
 it('groups actual paired prices and excludes uninterpretable prop handicaps',()=>{const rows=[q('OVER',10,1.9),q('UNDER',10,1.9),{...q('PROVIDER_O',4.5,1.9),market:'Rebounds_handicap_raw'},q('OVER',null,null)];const groups=reviewMarketGroups(rows);expect(groups).toHaveLength(1);expect(groups[0].map(q=>q.index)).toEqual([0,1]);});
});

it('formats player segment time as rounded minutes.seconds with a carry, preserving NULL',()=>{
 expect(playerSegmentTime(473.3)).toBe('7.53');expect(playerSegmentTime(246.7)).toBe('4.07');
 expect(playerSegmentTime(59.6)).toBe('1.00');expect(playerSegmentTime(0)).toBe('0.00');expect(playerSegmentTime(null)).toBe('—');
});
it('orders actual quarters numerically and includes saved overtime without inventing missing scores',()=>{
 expect(finalQuarters({'4':22,'1':20,'3':23,'2':30,'5':9},{'1':23,'2':27,'3':22,'4':23,'5':6})).toEqual({ot:true,text:'20:23 · 30:27 · 23:22 · 22:23 · OT1 9:6'});
 expect(finalQuarters({'Q1':0,'OT1':4},{'Q1':null,'OT1':null})).toEqual({ot:true,text:'0:— · OT1 4:—'});
 expect(finalQuarters(null,null)).toEqual({ot:false,text:''});
});


afterEach(()=>{cleanup();vi.unstubAllGlobals()});
function directoryProfileFetch(){
 const fetcher=vi.fn(async(url:string)=>{
  const parsed=new URL(url,'http://test'),q=parsed.searchParams;
  const body=parsed.pathname.endsWith('/summary')?{identity:{game_id:'latest',season:'2027'},game:{game_id:'latest',home_team:'Other team',away_team:'Selected team',status:'finished',game_date:'2026-01-01T12:00:00Z'}}:
   parsed.pathname.endsWith('/team-form')&&q.get('history_only')?{available:false,data:{items:[],next_offset:null}}:
   parsed.pathname.endsWith('/team-form')?{available:true,data:{teams:{home:{history:[]},away:{history:[]}}}}:
   parsed.pathname.endsWith('/players')?{available:true,data:{teams:{away:{team_name:'Selected team',players:[],game_players:[]}}}}:
   parsed.pathname.endsWith('/player-segments')?{available:true,data:{team_side:q.get('team_side'),window:q.get('window'),side:q.get('side'),window_sec:q.get('window_sec'),columns:['period','start','end','games','seconds_on','seconds_off','points'],players:[{player_id:'other',player_name:'Other player',games:1,rows:[['Q1',0,720,1,473.3,246.7,7]]}]}}:
   {available:false,data:{team_side:q.get('team_side'),window:q.get('window'),side:q.get('side'),window_sec:q.get('window_sec'),rows:[]}};
  return {ok:true,json:async()=>body};
 });vi.stubGlobal('fetch',fetcher);return fetcher;
}
it('team directory panels keep the selected away team and use the inclusive through-game route',async()=>{
 const fetcher=directoryProfileFetch();render(<DirectoryProfile league="nba" season="2027" gameId="latest" teamName="Selected team"/>);
 await screen.findByTestId('team-form-away');expect(fetcher.mock.calls.some(([url])=>url.includes('/teams/nba/2027/Selected%20team/through/latest/team-form'))).toBe(true);expect(screen.queryByTestId('team-form-home')).toBeNull();expect(screen.getByTestId('directory-profile').getAttribute('data-asof-game')).toBe('latest');
 fireEvent.click(screen.getByRole('button',{name:'H2H'}));
 await waitFor(()=>expect(fetcher.mock.calls.some(([url])=>url.includes('team_side=away&venue=all&h2h=true'))).toBe(true));
 fireEvent.click(screen.getByRole('tab',{name:'Отрезки'}));
 await waitFor(()=>expect(fetcher.mock.calls.some(([url])=>url.includes('/latest/segments?team_side=away'))).toBe(true));
 expect(screen.getByRole('group',{name:'Команда отрезков'}).querySelectorAll('button')).toHaveLength(1);
 expect(screen.queryByRole('button',{name:'Other team'})).toBeNull();
});
it('player directory never substitutes a different player when the selected current sample is absent',async()=>{
 const fetcher=directoryProfileFetch(),change=vi.fn();render(<DirectoryProfile league="nba" season="2027" gameId="latest" teamName="Selected team" playerId="missing" playerName="New player" onPlayerChange={change}/>);
 const select=await screen.findByLabelText('Игрок по отрезкам');expect((select as HTMLSelectElement).value).toBe('missing');expect(document.querySelector('.personal-table')).toBeNull();
 fireEvent.change(select,{target:{value:'other'}});await screen.findAllByText('7.0');expect(change).toHaveBeenCalledWith('other');expect(document.querySelector('.personal-table')?.textContent).toContain('7.53 / 4.07');
 expect(fetcher.mock.calls.some(([url])=>url.includes('team_side=away'))).toBe(true);
});

it('current team player statistics do not offer a misleading Pregame/game-boxscore mode',async()=>{
 directoryProfileFetch();render(<DirectoryProfile league="nba" season="2027" gameId="latest" teamName="Selected team"/>);
 await screen.findByTestId('team-form-away');fireEvent.click(screen.getByRole('tab',{name:'Игроки подробно'}));
 await waitFor(()=>expect(document.querySelector('.recent-team h3')?.textContent).toBe('Selected team'));
 expect(screen.queryByRole('group',{name:'Статистика игроков'})).toBeNull();
});
