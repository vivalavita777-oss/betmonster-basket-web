import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {CalculationsSection,LineMarketsSection,TeamFormSection,PlayersSection,SegmentsSection,useRead,calculateM2Scenario,calculateLineupHistory,lineupPointsEquivalent} from '@/components/per100/MatchCenter';
import type {CenterBlock,MarketsData,PrematchData,TeamFormData} from '@/lib/per100/types';
import {StrictMode} from 'react';

afterEach(()=>{cleanup();vi.unstubAllGlobals()});

it('segments use separate bases, real samples, native periods and lazy full-identity URLs',async()=>{
 const metric=(v:number|null,basis='EVENT_TIME')=>({value:v,quality:'D',basis,games_used:3,game_ids:['a','b','c'],reason_codes:[]});
 const side={event_time:Object.fromEntries(['points','fgm_2','fga_2','fgm_3','fga_3','ftm','fta'].map(k=>[k,metric(k==='points'?47:10)])),
  possession_end:{settled_ppp:{...metric(45/27,'POSSESSION_END'),numerator:45,denominator:27},settled_possession_points:metric(45,'POSSESSION_END'),completed_possessions:metric(27,'POSSESSION_END'),
   completed_duration_median_sec:{...metric(17.5,'POSSESSION_END'),observations:25},completed_duration_p25_sec:metric(9,'POSSESSION_END'),completed_duration_p75_sec:metric(25,'POSSESSION_END'),turnover_ending:metric(2,'POSSESSION_END')},
  overlap:{offense_control_seconds_in_window:metric(400,'OVERLAP')},
  display:{points:metric(47/3),ppp:{...metric(45/27,'POSSESSION_END'),numerator:45,denominator:27},two:metric(50),three:metric(null),seconds:{...metric(15,'POSSESSION_END'),numerator:375,denominator:25},
   tov:{...metric(1.5),numerator:3,denominator:2,games_used:2,game_ids:['a','b']},oreb:{...metric(0),numerator:0,denominator:3},dreb:metric(null),ast:metric(4),fouls:metric(2.5)}};
 const fetcher=vi.fn(async(url:string)=>{
  const query=new URL(url,'http://local').searchParams;const team_side=query.get('team_side'),window_sec=query.get('window_sec'),window=query.get('window'),sideFilter=query.get('side');
  return {ok:true,json:async()=>({available:true,identity:{league_id:20,season:'2027'},data:{team_side,window_sec,window,side:sideFilter,team_name:team_side==='home'?'Girona':'Coruna',
   rows:[{name:'Q1:600-720',period:'Q1',start:600,end:720,for:side,against:side},{name:'OT2:200-300',period:'OT2',start:200,end:300,for:side,against:side}],
   periods:['Q1','OT2'],warnings:['PUBLISHED_PARTIAL'],sample:{games_available:3},
   provenance:{target_game_id:'target',source_game_ids:['a','b','c'],publication_status:'PUBLISHED_PARTIAL'}}})};
 });
 vi.stubGlobal('fetch',fetcher);
 render(<SegmentsSection base="/api/v2/games/nba/2027/target" home="Girona" away="Coruna"/>);
 await screen.findByRole('button',{name:'Q1 · 10:00–12:00'});
 expect(fetcher.mock.calls[0][0]).toBe('/api/backend/api/v2/games/nba/2027/target/segments?team_side=home&window_sec=300&window=season&side=all');
 expect(screen.getByTestId('segment-details').textContent).toContain('1.667');
 expect(screen.getByTestId('segment-details').textContent).toContain('45 / 45');
 expect(screen.getByTestId('segment-details').textContent).toContain('OVERLAP');
 expect(screen.getByTestId('segment-details').textContent).toContain('D');
 const table=screen.getByTestId('historical-segments').querySelector('.segMetricsTable')!;
 const cells=table.querySelector('tbody tr')!.children;
 expect(cells[7].textContent).toBe('15.0 / 15.0');
 expect(cells[8].textContent).toBe('1.5 / 1.5');
 expect(cells[8].querySelector('span')!.title).toContain('Сумма: 3.00');
 expect(cells[8].querySelector('span')!.title).toContain('N=2');
 expect(cells[8].querySelector('span')!.title).toContain('a, b');
 expect(cells[9].textContent).toBe('0.0 / 0.0');
 expect(cells[10].textContent).toBe('- / -');
 expect(screen.getByText('Медиана длительности, с').parentElement!.textContent).toContain('17.50 / 17.50');
 expect(screen.getByText('Медиана длительности, с').parentElement!.querySelector('b')!.title).toContain('25');
 expect(screen.getByText('P25 длительности, с').parentElement!.textContent).toContain('9.00 / 9.00');
 expect(screen.getByText('P75 длительности, с').parentElement!.textContent).toContain('25.00 / 25.00');
 expect(screen.getByText('Завершение: потеря').parentElement!.textContent).toContain('2 / 2');
 expect(screen.queryByRole('button',{name:'OT2 · 3:20–5:00'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'OT2'}));
 expect(screen.getByRole('button',{name:'OT2 · 3:20–5:00'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Coruna'}));
 await screen.findByRole('button',{name:'Q1 · 10:00–12:00'});
 expect(fetcher.mock.calls.at(-1)?.[0]).toContain('team_side=away&window_sec=300');
 fireEvent.click(screen.getByRole('button',{name:'3:20'}));
 await waitFor(()=>expect(fetcher.mock.calls.at(-1)?.[0]).toContain('team_side=away&window_sec=200'));
 fireEvent.click(screen.getByRole('button',{name:'L5'}));
 await waitFor(()=>expect(screen.getByTestId('segments-sample').textContent).toContain('L5 · Overall'));
 expect(fetcher.mock.calls.at(-1)?.[0]).toContain('window=last5&side=all');
 fireEvent.click(screen.getByRole('button',{name:'Away'}));
 await waitFor(()=>expect(screen.getByTestId('segments-sample').textContent).toContain('L5 · Away'));
 expect(fetcher.mock.calls.at(-1)?.[0]).toContain('window=last5&side=away');
 fireEvent.click(screen.getByRole('button',{name:'L10'}));
 await waitFor(()=>expect(screen.getByTestId('segments-sample').textContent).toContain('L10 · Away'));
});

it('segments clear old charts while a different ASOF cohort is loading and explain an empty venue',async()=>{
 const pending:Array<(value:unknown)=>void>=[];
 const fetcher=vi.fn(()=>new Promise(resolve=>pending.push(resolve)));
 vi.stubGlobal('fetch',fetcher);
 render(<SegmentsSection base="/api/v2/games/nbl/2027/target" home="Team A" away="Team B"/>);
 const empty=(window:string,side:string,reason:string)=>({ok:true,json:async()=>({available:false,reason,data:{team_side:'home',window_sec:'300',window,side,rows:[],periods:[],warnings:[],provenance:null}})});
 await act(async()=>pending[0](empty('season','all','NO_EXACT_ASOF_PBP_SNAPSHOT')));
 expect(screen.getByText(/История игр может существовать отдельно/)).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'L5'}));
 expect(screen.queryByText(/История игр может существовать отдельно/)).toBeNull();
 expect(screen.getByText('Загрузка…')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Home'}));
 await act(async()=>pending[2](empty('last5','home','NO_HISTORY_IN_SELECTED_SLICE')));
 await screen.findByText('В выбранной выборке до начала этого матча нет игр.');
 await act(async()=>pending[1](empty('last5','all','NO_EXACT_ASOF_PBP_SNAPSHOT')));
 expect(screen.getByText('В выбранной выборке до начала этого матча нет игр.')).toBeTruthy();
 expect(screen.queryByText(/История игр может существовать отдельно/)).toBeNull();
});

it('segments report a missing ASOF snapshot without claiming that all game history is missing',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({available:false,reason:'NO_EXACT_ASOF_PBP_SNAPSHOT',data:{team_side:'home',window_sec:'300',window:'season',side:'all',rows:[],periods:[],warnings:[],provenance:null}})})));
 render(<SegmentsSection base="/api/v2/games/acb-liga/2027/no-snapshot" home="Home" away="Away"/>);
 await screen.findByText('NO_EXACT_ASOF_PBP_SNAPSHOT',{selector:'p'});
 expect(screen.getByText(/История игр может существовать отдельно/)).toBeTruthy();
});

it('labels the NBA source season and each metric sample without mixing current PPG',()=>{
 const game={league_id:20,league:'NBA',season:'2027',game_id:'current',game_date:'2026-10-23',opponent:'Other',side:'home',
  points:96,opp_points:112,result:'L',quality:'B',reason_codes:[],quarters:{},opponent_quarters:{},counts:{}};
 const teamForm={identity:{league_id:20,league:'NBA',season:'2027',game_id:'target'},available:true,status:'CONNECTED',
  data:{teams:{home:{team_name:'Charlotte Hornets',history:[game],recent_games:[game],splits:{}},away:null},h2h_games:[]}} as unknown as CenterBlock<TeamFormData>;
 const profile={identity:teamForm.identity,available:true,data:{teams:{home:{team_name:'Charlotte Hornets',source:'PROFILE_V2_SNAPSHOT',
  overview:{gp:3,games_used:3,pts:112.3,opp_pts:121.7,ortg:117.8,drtg:124.7,net_rtg:-13.5,pace40_shared:74.2,pace48_shared:89.04},
  paired_rates:{ortg:{quality:'A',games_used:3},drtg:{quality:'C',games_used:1},net_rtg:{quality:'C',games_used:1},pace40_shared:{quality:'C',games_used:1},pace48_shared:{quality:'C',games_used:1,basis:'SHARED_EXACT_PBP_PER48'}},
  profile_context:{target_season:'2027',source_seasons:['2026'],season_stat_membership:'regular_season',history_policy:'PRIOR_REGULAR_SEASON_FALLBACK_NO_BLEND',fallback:true,current_season_games:1,traditional_games:3}}}}} as unknown as CenterBlock<PrematchData>;
 render(<TeamFormSection read={{data:teamForm,error:''}} homeProfile={{data:profile,error:''}} league="nba" venues={{home:'all',away:'all'}} onVenueChange={vi.fn()}/>);
 expect(screen.getByTestId('profile-source-home').textContent).toContain('Регулярный сезон источника 2026');
 expect(screen.getByTestId('profile-source-home').textContent).toContain('сезон матча 2027');
 const home=screen.getByTestId('team-form-home');
 expect(home.querySelector('.mc-kpi-table')?.textContent).toContain('112.3');
 expect(home.querySelector('.mc-kpi-table')?.textContent).not.toContain('96.0');
 expect(home.textContent).toContain('ORtg: N=3 · A');
 expect(home.textContent).toContain('DRtg: N=1 · C');
 expect(home.querySelector('.mc-kpi-table')?.textContent).toContain('Pace48');
 expect(home.querySelector('.mc-kpi-table')?.textContent).toContain('89.0');
 expect(home.querySelector('.mc-kpi-table')?.textContent).not.toContain('Pace40');
 expect(screen.getByTestId('pace-basis-home').textContent).toContain('2880');
 expect(home.textContent).toContain('Форма ниже: только регулярный сезон 2027');
});

it('renders NBA statistical quotes and labels capture time separately from quote update time',()=>{
 const quote=(market:string,line:number)=>({source:'Fonbet',bookmaker:'Fonbet',period:'FT',market,side:'OVER',line,odds:1.9,
  quote_at:null,fetched_at:'2026-10-24T20:51:54Z',freshness:'UNKNOWN_TIMESTAMP'});
 const markets={identity:{league_id:20,league:'NBA',season:'2027',game_id:'target'},available:true,
  data:{rows:[quote('total',228.5),quote('2-Points_team_total_home',27.5),quote('3-Points_total',28.5)]}} as unknown as CenterBlock<MarketsData>;
 render(<LineMarketsSection markets={{data:markets,error:''}} teamForm={{data:null,error:''}} venues={{home:'all',away:'all'}} coverageWindow="season" onCoverageWindow={vi.fn()}/>);
 expect(screen.getByText('228.5')).toBeTruthy();
 expect(screen.getByText('27.5')).toBeTruthy();
 expect(screen.getByText('28.5')).toBeTruthy();
 expect(screen.getByText(/Получено 23:51:54 MSK/)).toBeTruthy();
 expect(screen.queryByText(/^Обновлено/)).toBeNull();
});

function Probe({url}:{url:string}){
 const read=useRead<{name:string}>(url);
 return <span>{read.error||read.data?.name||'loading'}</span>;
}

it('an older navigation response cannot overwrite the new full-identity result',async()=>{
 const resolvers:Array<(value:unknown)=>void>=[];
 const fetcher=vi.fn((_url:string)=>new Promise(resolve=>resolvers.push(resolve)));
 vi.stubGlobal('fetch',fetcher);
 const view=render(<Probe url="/api/v2/games/nba/2026-27/same/summary"/>);
 view.rerender(<Probe url="/api/v2/games/nbl/2027/same/summary"/>);
 await act(async()=>resolvers[1]({ok:true,json:async()=>({name:'NBL'})}));
 await screen.findByText('NBL');
 await act(async()=>resolvers[0]({ok:true,json:async()=>({name:'NBA'})}));
 expect(screen.getByText('NBL')).toBeTruthy();
 expect(fetcher.mock.calls.map(call=>call[0])).toEqual([
  '/api/backend/api/v2/games/nba/2026-27/same/summary',
  '/api/backend/api/v2/games/nbl/2027/same/summary',
 ]);
});

it('shows an HTTP failure without a retry that could mask the backend error',async()=>{
 const fetcher=vi.fn(async()=>({ok:false,status:503}));vi.stubGlobal('fetch',fetcher);
 render(<Probe url="/api/v2/games/nbl/2027/34/players"/>);
 await screen.findByText('503');expect(fetcher).toHaveBeenCalledTimes(1);
});

it('shares Strict Mode in-flight requests and bounds simultaneous reads to two',async()=>{
 const resolvers:Array<(value:unknown)=>void>=[];
 const fetcher=vi.fn((_url:string)=>new Promise(resolve=>resolvers.push(resolve)));vi.stubGlobal('fetch',fetcher);
 render(<StrictMode><Probe url="/api/v2/a"/><Probe url="/api/v2/b"/><Probe url="/api/v2/c"/></StrictMode>);
 expect(fetcher).toHaveBeenCalledTimes(2);
 await act(async()=>resolvers[0]({ok:true,json:async()=>({name:'first'})}));
 await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(3));
 await act(async()=>{resolvers[1]({ok:true,json:async()=>({name:'second'})});resolvers[2]({ok:true,json:async()=>({name:'third'})})});
 expect(fetcher.mock.calls.map(call=>call[0])).toEqual(['/api/backend/api/v2/a','/api/backend/api/v2/b','/api/backend/api/v2/c']);
});

it('renders only verified full-game market quotes without displaying provider names',async()=>{
 const quote={source:'Fonbet',bookmaker:'Fonbet',market:'total',side:'OVER',line:170.5,odds:1.91,
  quote_at:'2026-10-01T10:00:00Z',freshness:'HISTORICAL',snapshot_kind:'LAST_SAVED',edge:null};
 const markets={identity:{league_id:100,league:'ACB Liga',season:'2027',game_id:'105405'},status:'CONNECTED',available:true,reason:null,source:'euro_basket_games',version:'v1',as_of:{game_id:'105405',kickoff:null,history_operator:'<'},data:{rows:[{...quote,period:'FT'},{...quote,period:'Q1',line:40.5}],fonbet:{status:'CONNECTED'}}} as unknown as CenterBlock<MarketsData>;
 const noTeamForm={data:null,error:''};
 render(<LineMarketsSection markets={{data:markets,error:''}} teamForm={noTeamForm} venues={{home:'all',away:'all'}} coverageWindow="season" onCoverageWindow={vi.fn()}/>);
 expect(screen.getByText('170.5')).toBeTruthy();expect(screen.getByText('1.91')).toBeTruthy();
 expect(screen.queryByText('Fonbet')).toBeNull();expect(screen.queryByText('40.5')).toBeNull();
});

it('calculates away-team coverage from that team’s own selected game sample',()=>{
 const quote=(market:string,side:'OVER'|'UNDER',line=85)=>({source:'Fonbet',bookmaker:'Fonbet',market,side,line,odds:1.9,period:'FT',status:'AVAILABLE',quality_reason:null,quote_at:'2026-10-01T10:00:00Z'});
 const markets={identity:{league_id:100,league:'ACB Liga',season:'2027',game_id:'105405'},status:'CONNECTED',available:true,reason:null,source:'euro_basket_games',version:'v1',as_of:{game_id:'105405',kickoff:null,history_operator:'<'},data:{rows:[quote('team_total_away','OVER'),quote('team_total_away','UNDER'),quote('2PM_team_total_away','OVER',24.5),quote('2PM_team_total_away','UNDER',24.5),quote('2PM_total','OVER',43.5),quote('2PM_total','UNDER',43.5)]}} as unknown as CenterBlock<MarketsData>;
 const game={league_id:100,league:'ACB Liga',season:'2027',game_id:'105404',game_date:'2026-10-17',side:'away',opponent:'Girona',points:88,opp_points:80,result:'W',ortg:null,drtg:null,pace40:null,off_possessions:null,def_possessions:null,seconds:null,quality:'A',reason_codes:[],basis:'PBP',quarters:{},opponent_quarters:{},counts:{},opponent_counts:{}};
 const teamForm={identity:markets.identity,status:'CONNECTED',available:true,reason:null,source:'euro_basket_games',version:'v1',as_of:markets.as_of,data:{teams:{home:{team_name:'Girona',history:[],recent_games:[],splits:{}},away:{team_name:'Coruna',history:[game],recent_games:[game],splits:{}}}}} as unknown as CenterBlock<TeamFormData>;
 render(<LineMarketsSection markets={{data:markets,error:''}} teamForm={{data:teamForm,error:''}} venues={{home:'all',away:'all'}} coverageWindow="season" onCoverageWindow={vi.fn()}/>);
 const awayCard=screen.getByRole('heading',{name:'Coruna'}).closest('article');
 expect(awayCard?.textContent).toContain('1/1');
 expect(awayCard?.textContent).toContain('24.5');
 expect(screen.getByRole('heading',{name:'Матчевые тоталы'}).closest('article')?.textContent).toContain('43.5');
});

it('links cross-season Team Form and H2H rows using each stored season',async()=>{
 const game={league_id:100,league:'ACB Liga',season:'2026',game_id:'104756',game_date:'2026-05-29T18:30:00Z',
  side:'home',opponent:'Other',points:95,opp_points:90,result:'W',ortg:120,drtg:112.5,pace40:80,
  off_possessions:79,def_possessions:80,seconds:2400,quality:'A',reason_codes:[],basis:'PBP',quarters:{'1':20},
  opponent_quarters:{'1':18},counts:{two_pm:20,two_pa:40,three_pm:10,three_pa:25,reb:35,ast:18,tov:12}};
 const payload={identity:{league_id:100,league:'ACB Liga',season:'2027',game_id:'target'},available:true,status:'CONNECTED',
  reason:null,source:'euro_basket_games',version:'v1',as_of:{game_id:'target',kickoff:'2026-10-18T10:00:00Z',history_operator:'<'},
  data:{history_scope:{scope:'ALL_SEASONS_SAME_LEAGUE',league_id:100,league:'ACB Liga',seasons:['2026','2027'],team_identity:'EXACT_CANONICAL_TEAM_NAME'},
   teams:{home:{team_name:'Girona',history:[game],recent_games:[game],splits:{all:{last5:{overview:{gp:1,wins:1}}}}}},
   h2h_games:[{league_id:100,league:'ACB Liga',season:'2026',game_id:'104756',game_date:game.game_date,home_team:'Girona',away_team:'Other',
    home_score:95,away_score:90,home_quarters:{'1':20},away_quarters:{'1':18},result_for_target_home:'W'}],
   h2h:{available:true,games_available:1,returned:1,limit:10,truncated:false,scope:'ALL_SEASONS_SAME_LEAGUE',reason:null}}};
 const fetcher=vi.fn(async(_url:string)=>({ok:true,json:async()=>({data:{items:[game],next_offset:null}})}));vi.stubGlobal('fetch',fetcher);
 const read={data:payload as unknown as CenterBlock<TeamFormData>,error:''};
 render(<TeamFormSection read={read} league="acb-liga" venues={{home:'all',away:'all'}} onVenueChange={vi.fn()}/>);
 expect(screen.getAllByRole('link').length).toBe(1);
 fireEvent.click(screen.getAllByRole('button',{name:/Показать ещё 10/})[0]);
 await waitFor(()=>expect(screen.getAllByRole('link').length).toBe(2));
 expect(fetcher.mock.calls[0][0]).toContain('history_only=true');
 expect(screen.getAllByRole('link').map(link=>link.getAttribute('href'))).toEqual([
  '/games/acb-liga/2026/104756','/games/acb-liga/2026/104756',
 ]);
 expect(screen.getByTestId('h2h').textContent).toContain('Очные встречи');
});

it('uses Profile V2 AS-OF for top team ratings while keeping historical windows separate',()=>{
 const historyGame={league_id:100,league:'ACB Liga',season:'2027',game_id:'105395',game_date:'2026-10-10T19:00:00Z',
  opponent:'Breogan',side:'home',points:89,opp_points:91,result:'L',ortg:109,drtg:111,pace40:80,
  off_possessions:82,def_possessions:82,seconds:2400,quality:'A',reason_codes:[],basis:'PBP',quarters:{},opponent_quarters:{},counts:{}};
 const team=(name:string)=>({team_name:name,seasons:['2027'],history:[historyGame],recent_games:[historyGame],
  splits:{all:{season:{overview:{gp:37,ortg:109,drtg:111,net_rtg:-2,pace40_shared:80,pts:89,opp_pts:91},paired_rates:{}}}}});
 const teamForm={identity:{league_id:100,league:'ACB Liga',season:'2027',game_id:'105405'},status:'CONNECTED',available:true,
  reason:null,source:'euro_basket_games',version:'v1',as_of:{game_id:'105405',kickoff:'2026-10-18T10:00:00Z',history_operator:'<'},
  data:{teams:{home:team('Girona'),away:team('Coruna')},h2h_games:[],h2h:{games_available:0}}} as unknown as CenterBlock<TeamFormData>;
 const profileTeam={team_name:'Girona',available:true,reason:null,status:'CONNECTED',source:'PROFILE_V2_SNAPSHOT',snapshot_reason:null,
  overview:{gp:3,games_used:3,ortg:104.1,drtg:125,net_rtg:-20.9,pace40_shared:82,pts:84.7,opp_pts:103.3,two_p_pct:.533,three_p_pct:.316},
  paired_rates:{ortg:{value:104.1,quality:'A',games_used:3,reason_codes:[]},drtg:{value:125,quality:'A',games_used:3,reason_codes:[]},
   net_rtg:{value:-20.9,quality:'A',games_used:3,reason_codes:[]},pace40_shared:{value:82,quality:'A',games_used:3,reason_codes:[]}},
  counts:{},input_game_ids:['105381','105391','105395'],history_cutoff_at:'2026-10-18T13:00:00+03:00',generated_at:null,
  source_fingerprint:'snapshot',source_snapshot:null};
 const profile={identity:teamForm.identity,status:'CONNECTED',available:true,reason:null,source:'profile_v2',version:'v2',
  as_of:teamForm.as_of,data:{teams:{home:profileTeam,away:{...profileTeam,team_name:'Coruna'}},window:'season',side:'all'}} as unknown as CenterBlock<PrematchData>;
 render(<TeamFormSection read={{data:teamForm,error:''}} homeProfile={{data:profile,error:''}} league="acb-liga"
  venues={{home:'all',away:'all'}} onVenueChange={vi.fn()}/>);

 const kpis=screen.getByTestId('team-form-home').querySelector('.mc-kpi-table');
 expect(kpis?.textContent).toContain('104.1');
 expect(kpis?.textContent).toContain('125.0');
 expect(kpis?.textContent).toContain('82.0');
 expect(kpis?.textContent).not.toContain('109.0');
 expect(screen.getByTestId('team-form-home').querySelector('.mc-window-table')?.textContent).toContain('Season');
});

it('keeps Season windows and initial Recent Games in the selected season',()=>{
 const game=(season:string,gameId:string,points:number)=>({league_id:100,league:'ACB Liga',season,game_id:gameId,
  game_date:season==='2027'?'2026-10-10T19:00:00Z':'2026-05-10T19:00:00Z',opponent:'Opponent',side:'home',
  points,opp_points:90,result:points>90?'W':'L',ortg:null,drtg:null,pace40:null,off_possessions:null,def_possessions:null,
  seconds:null,quality:'A',reason_codes:[],basis:'PBP',quarters:{},opponent_quarters:{},counts:{}});
 const oldGame=game('2026','old',80),currentGame=game('2027','current',100);
 const team=(name:string)=>({team_name:name,seasons:['2026','2027'],history:[currentGame,oldGame],recent_games:[currentGame,oldGame],splits:{}});
 const payload={identity:{league_id:100,league:'ACB Liga',season:'2027',game_id:'target'},available:true,status:'CONNECTED',reason:null,
  source:'euro_basket_games',version:'v1',as_of:{game_id:'target',kickoff:null,history_operator:'<'},data:{teams:{home:team('Home'),away:null},h2h_games:[]}} as unknown as CenterBlock<TeamFormData>;
 render(<TeamFormSection read={{data:payload,error:''}} league="acb-liga" venues={{home:'all',away:'all'}} onVenueChange={vi.fn()}/>);
 const home=screen.getByTestId('team-form-home');
 expect(home.querySelector('.mc-window-table')?.textContent).toContain('100.0');
 expect(home.querySelector('.mc-window-table')?.textContent).not.toContain('80.0');
 expect(home.querySelector('.mc-history-table')?.textContent).not.toContain('2026-05-10');
 expect(home.querySelector('.mc-history-table')?.textContent).toContain('Сезон 2027');
});

it('shows shot makes over the same team’s attempts and preserves other team/opponent pairs',()=>{
 const game={league_id:100,league:'ACB Liga',season:'2027',game_id:'105395',game_date:'2026-10-10T19:00:00Z',
  opponent:'Breogan',side:'away',points:92,opp_points:115,result:'L',ortg:null,drtg:null,pace40:null,
  off_possessions:null,def_possessions:null,seconds:2400,quality:'C',reason_codes:[],basis:'PBP',quarters:{},opponent_quarters:{},
  counts:{two_pm:24,two_pa:45,three_pm:8,three_pa:24,reb:40,ast:14,tov:18,fouls:23},
  opponent_counts:{two_pm:15,two_pa:37,three_pm:10,three_pa:30,reb:38,ast:18,tov:19,fouls:25},markets:[]};
 const team={team_name:'Girona',seasons:['2027'],history:[game],recent_games:[game],splits:{}};
 const payload={identity:{league_id:100,league:'ACB Liga',season:'2027',game_id:'105405'},available:true,status:'CONNECTED',
  reason:null,source:'euro_basket_games',version:'v1',as_of:{game_id:'105405',kickoff:null,history_operator:'<'},
  data:{teams:{home:team,away:null},h2h_games:[]}} as unknown as CenterBlock<TeamFormData>;
 render(<TeamFormSection read={{data:payload,error:''}} league="acb-liga" venues={{home:'all',away:'all'}} onVenueChange={vi.fn()}/>);
 const cells=Array.from(document.querySelectorAll('.mc-history-table tbody tr td')).map(cell=>cell.textContent);
 expect(cells[17]).toBe('24/45');
 expect(cells[18]).toBe('8/24');
 expect(cells[19]).toBe('40/38');
 expect(cells[20]).toBe('14/18');
 expect(cells[21]).toBe('18/19');
 expect(cells[22]).toBe('23/25');
});


it('shows saved Expected and Confirmed projections independently without filling NULL or inventing consensus',()=>{
 const payload={identity:{league_id:102,league:'Euroleague',season:'2027',game_id:'80'},available:true,status:'CONNECTED',data:{variants:[
  {source:'calculation_exp',stage:'EXPECTED',models:{m2:{home:90,away:null,total:null}},generated_at:null,roster_basis:'expected'},
  {source:'calculation_conf',stage:'CONFIRMED',models:{m2:{home:91,away:82,total:173}},generated_at:null,roster_basis:'official_confirmed'}
 ]}} as unknown as CenterBlock<import('@/lib/per100/types').ModelsData>;
 render(<CalculationsSection read={{data:payload,error:''}} home="Home" away="Away"/>);
 expect(screen.getByRole('button',{name:'Подтверждённый состав'}).getAttribute('aria-pressed')).toBe('true');
 expect(document.querySelector('.mc-calculations-table tbody')?.textContent).toContain('173.0');
 fireEvent.click(screen.getByRole('button',{name:'Ожидаемый состав'}));
 const cells=Array.from(document.querySelectorAll('.mc-calculations-table tbody td')).map(x=>x.textContent);
 expect(cells.slice(0,3)).toEqual(['90.0','-','-']);
 expect(document.querySelector('.mc-calculations-table tbody')?.textContent).not.toContain('CONSENSUS');
});

it('reuses all Recent Games columns and exact team shot attempts for H2H',()=>{
 const game={league_id:100,league:'ACB Liga',season:'2026',game_id:'prior',game_date:'2026-04-01',side:'away',opponent:'Coruna',
  points:93,opp_points:90,result:'W',quality:'C',reason_codes:[],quarters:{},opponent_quarters:{},counts:{two_pm:24,two_pa:46,three_pm:9,three_pa:25},opponent_counts:{}};
 const payload={identity:{league_id:100,league:'ACB Liga',season:'2027',game_id:'target'},available:true,status:'CONNECTED',data:{
  teams:{home:{team_name:'Girona',history:[],recent_games:[],splits:{}}},h2h_games:[game],h2h:{truncated:false,games_available:1}}} as unknown as CenterBlock<TeamFormData>;
 render(<TeamFormSection read={{data:payload,error:''}} league="acb-liga" venues={{home:'all',away:'all'}} onVenueChange={vi.fn()}/>);
 const table=screen.getByTestId('h2h').querySelector('.mc-history-table');
 expect(table?.querySelectorAll('thead th')).toHaveLength(23);
 expect(table?.textContent).toContain('Off/Def s');expect(table?.textContent).toContain('24/46');expect(table?.textContent).toContain('Сезон 2026');
});


it('exposes numeric D source metrics and explicit NULL in the saved-metrics disclosure',async()=>{
 const game={league_id:100,league:'ACB Liga',season:'2027',game_id:'prior',game_date:'2026-10-01',side:'home',opponent:'Other',
  points:90,opp_points:80,result:'W',quality:'D',reason_codes:[],quarters:{},opponent_quarters:{},counts:{},
  saved_metrics:{pbp:{OffRtg:123.456789,Pace:null}},saved_metric_quality:{'PBP.OffRtg':'D'}};
 const payload={identity:{league_id:100,league:'ACB Liga',season:'2027',game_id:'target'},available:true,status:'CONNECTED',data:{
  teams:{home:{team_name:'Home',history:[game],recent_games:[game],splits:{}}},h2h_games:[]}} as unknown as CenterBlock<TeamFormData>;
 render(<TeamFormSection read={{data:payload,error:''}} league="acb-liga" venues={{home:'all',away:'all'}} onVenueChange={vi.fn()}/>);
 const detail=screen.getByText('Все сохранённые расчётные метрики этих игр').closest('details') as HTMLDetailsElement;
 await act(async()=>{detail.open=true;fireEvent(detail,new Event('toggle'))});
 await screen.findByText('123.456789');
 expect(detail.textContent).toContain('D');
 const values=Array.from(detail.querySelectorAll('tbody tr')).map(r=>r.textContent);
 expect(values.some(text=>text?.includes('Pace—'))).toBe(true);
});


it('Players keeps numeric D and NULL, hides GP zero and diagnostic columns',async()=>{
 const rate=(quality:string,n:number)=>({quality,games_used:n,game_ids:['a'],reason_codes:[]});
 const player={player_id:'1',player_name:'Saved player',stats:{points:10},gp:2,input_game_ids:['a','b'],
  onoff:{games:2,quality:'D',on:{ortg:125,drtg:null,net_rtg:null,seconds_on:1200,
   paired_rates:{ortg:rate('D',2),drtg:rate('D',0),net_rtg:rate('D',0)}},
   off:{ortg:110,drtg:120,net_rtg:-10,seconds_off:600,paired_rates:{ortg:rate('C',1),drtg:rate('A',1),net_rtg:rate('C',1)}},net_onoff:null,net_onoff_sample:rate('D',0)}};
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({available:true,data:{teams:{home:{team_name:'Home',players:[player,{...player,player_id:'dnp',player_name:'DNP player',gp:0}],game_players:[]}}}})})));
 render(<PlayersSection base="/api/v2/games/euroleague/2027/test-v4" window="season" side="all" finished={false}/>);
 await screen.findByText('Saved player');
 const section=screen.getByTestId('players');
 expect(section.textContent).toContain('125.0');
 expect(section.textContent).not.toContain('D · N=2');
 expect(section.textContent).not.toContain('DNP player');
 expect(section.querySelector('thead')?.textContent).not.toContain('Profile');
 expect(section.querySelector('thead')?.textContent).not.toContain('Sample / quality');
 expect(section.textContent).toContain('OFF ORtg / DRtg');
 expect(section.textContent).not.toContain('C · N=1');
 const row=screen.getByText('Saved player').closest('tr')!;
 expect(row.cells[11].textContent).toBe('1200');
 expect(row.cells[12].textContent).toBe('600');
 expect(row.cells[13].textContent).toBe('125.0 / -');
 expect(row.cells[13].querySelector('span')?.title).toContain('D');
});

function m2Fixture():import('@/lib/per100/types').M2ScenarioSeed{
 return {available:true,reason:null,source:'calculation_exp',generated_at:null,fingerprint:'saved',basis:'frozen',
  baseline:{home_pts:127.2,away_pts:127.2,total:254.4,spread:0,pace:80,home_off:125,home_def:107.5,away_off:125,away_def:107.5},
  calibration:{baseline:100,hca:0,pace_min:70,pace_max:90,pace_home_w:.5,pace_away_w:.5,home_adj:0,away_adj:0},
  teams:Object.fromEntries(['home','away'].map(side=>[side,{team_name:side,regulation:48,
   players:Array.from({length:6},(_,n)=>({player_id:side+n,name:side+n,prior:40,precision:1,base_minutes:40,ortg:100+n*10,drtg:105+n,pace40:80}))}]))};
}

it('M2 reprojects conserved NBA minutes on exclusion and restores the saved baseline',()=>{
 const seed=m2Fixture();const base=calculateM2Scenario(seed),scenario=calculateM2Scenario(seed,['home0']);
 expect(base.forecast?.home_pts).toBeCloseTo(127.2);
 expect(base.teams.home.pace).toBe(96); // stored internal Pace40 -> NBA Pace48
 expect(scenario.teams.home.minutes).toBeCloseTo(240);
 expect(Object.values(scenario.teams.home.by_player).every(n=>n<=48)).toBe(true);
 expect(scenario.teams.home.ortg).toBe(130);
 expect(scenario.forecast?.home_pts).toBeCloseTo(132);
 expect(scenario.teams.away).toEqual(base.teams.away);
 expect(calculateM2Scenario(seed,['home0','home1']).reason).toBe('FEWER_THAN_FIVE_PLAYERS');
 expect(calculateM2Scenario(seed).forecast).toEqual(base.forecast);
});

function rosterFixture():import('@/lib/per100/types').PlayersData{
 const seed=m2Fixture();
 return {m2_scenario:seed,window:'season',side:'all',teams:Object.fromEntries(['home','away'].map(side=>[side,{
  team_name:side,game_players:[],players:seed.teams[side].players.map(p=>({player_id:p.player_id,player_name:p.name,gp:2,stats:{minutes:40},match_roster:{starter:p.player_id===side+'4',availability:'AVAILABLE'}})),
  lineup_history:{game_ids:['a','b'],excluded_games:[],regulation:48,season:'2027',window:'season',side:'all',basis:'SAVED',stints:[
   {game_id:'a',players:[0,1,2,3,4].map(n=>side+n),seconds:240,points_for:40,points_against:30,off_possessions:20,def_possessions:20,quality:'D',metric_quality:{},reason_codes:[]},
   {game_id:'b',players:[1,2,3,4,5].map(n=>side+n),seconds:120,points_for:10,points_against:20,off_possessions:10,def_possessions:10,quality:'A',metric_quality:{},reason_codes:[]}]
  }
 }]))} as unknown as import('@/lib/per100/types').PlayersData;
}

it('integrates switches once per player, ranks starters first and keeps M2 separate',async()=>{
 const fetcher=vi.fn(async()=>({ok:true,json:async()=>({available:true,data:rosterFixture()})}));
 vi.stubGlobal('fetch',fetcher);
 render(<PlayersSection base="/api/v2/games/nba/2027/m2-integrated" window="season" side="all" finished={false}/>);
 const player=await screen.findByRole('switch',{name:'home: home0'});
 expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.getAllByText('home0')).toHaveLength(1);
 expect(screen.getByTestId('players-team-home').querySelector('tbody tr td')?.textContent).toBe('home4');
 expect(screen.getByTestId('m2-scenario-forecast').textContent).toContain('254.4');
 fireEvent.click(player);
 expect(player.getAttribute('aria-checked')).toBe('false');
 expect(screen.getByTestId('players-team-home').querySelector('[data-testid="roster-history-sample"]')?.textContent).toContain('2:00');
 expect(screen.getByTestId('m2-scenario-forecast').textContent).toContain('132.0');
 expect(screen.getByTestId('m2-roster-home').textContent).toContain('240 / 240');
 expect(fetcher).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole('switch',{name:'home: home5'}));
 expect(screen.getByTestId('players-team-home').textContent).toContain('При этих условиях сыгранных отрезков нет');
 fireEvent.click(screen.getByRole('button',{name:'Вернуть состав из БД'}));
 expect(screen.getByTestId('m2-scenario-forecast').textContent).toContain('254.4');
});

it('pools only jointly matching five-player stints, keeps numeric D and propagates NULL',()=>{
 const h=rosterFixture().teams.home.lineup_history!;
 const all=calculateLineupHistory(h),one=calculateLineupHistory(h,['home0']);
 expect(all.ortg).toBeCloseTo(100*50/30);expect(all.drtg).toBeCloseTo(100*50/30);
 expect(all.pace).toBe(240); // 30 shared possessions in 6 minutes, normalized to 48.
 expect(one.ortg).toBe(100);expect(one.drtg).toBe(200);expect(one.seconds).toBe(120);
 expect(calculateLineupHistory(h,['home0','home5']).stints).toBe(0);
 const partial=structuredClone(h);partial.stints[0].def_possessions=null;
 expect(calculateLineupHistory(partial).ortg).toBeCloseTo(all.ortg!);
 expect(calculateLineupHistory(partial).drtg).toBeNull();expect(calculateLineupHistory(partial).net).toBeNull();expect(calculateLineupHistory(partial).pace).toBeNull();
 expect(calculateLineupHistory(partial).partial).toBe(true);
 partial.stints[0].points_for=0;expect(calculateLineupHistory(partial).points_for).toBe(10);
 expect(calculateLineupHistory(undefined).ortg).toBeNull();
});

it('refreshes the database roster, applies a new OUT and cancels polling on unmount',async()=>{
 vi.useFakeTimers();let update=false;
 const fetcher=vi.fn(async()=>{const data=rosterFixture();data.teams.home.players[0].injury_status='OUT';if(update)data.teams.home.players[0].match_roster!.availability='OUT';return {ok:true,json:async()=>({available:true,data})}});
 vi.stubGlobal('fetch',fetcher);
 try{
  let root:ReturnType<typeof render>;
  await act(async()=>{root=render(<PlayersSection base="/api/v2/games/nba/2027/refresh" window="season" side="all" finished={false}/>)});
  expect(screen.getByRole('switch',{name:'home: home0'}).getAttribute('aria-checked')).toBe('true');
  fireEvent.click(screen.getByRole('switch',{name:'home: home5'}));
  update=true;await act(async()=>{await vi.advanceTimersByTimeAsync(30000)});
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('switch',{name:'home: home5'}).getAttribute('aria-checked')).toBe('true');
  expect(screen.getByRole('switch',{name:'home: home0'}).getAttribute('aria-checked')).toBe('false');
  expect(screen.getByTestId('players-team-home').querySelector('[data-testid="roster-history-sample"]')?.textContent).toContain('2:00');
  root!.unmount();await vi.advanceTimersByTimeAsync(30000);expect(fetcher).toHaveBeenCalledTimes(2);
 }finally{vi.useRealTimers()}
});

it('H2H names both teams and explains team-oriented scores while keeping historical venues',()=>{
 const game={league_id:100,league:'ACB Liga',season:'2026',game_id:'old',game_date:'2026-03-01',opponent:'Other',side:'away',
  perspective_team:'Team',home_team:'Other',away_team:'Team',home_score:90,away_score:80,
  points:80,opp_points:90,result:'L',quality:'C',reason_codes:[],quarters:{},opponent_quarters:{},counts:{}};
 const block={identity:{league_id:100,league:'ACB Liga',season:'2027',game_id:'target'},available:true,
  data:{teams:{home:{team_name:'Team',history:[],recent_games:[],splits:{}},away:{team_name:'Other',history:[],recent_games:[],splits:{}}},
   h2h_games:[game],h2h:{games_available:1,truncated:false}}} as unknown as CenterBlock<TeamFormData>;
 render(<TeamFormSection read={{data:block,error:''}} league="acb-liga" venues={{home:'all',away:'all'}} onVenueChange={vi.fn()}/>);
 const h2h=screen.getByTestId('h2h');
 expect(h2h.querySelector('h3')?.textContent).toContain('Team — Other');
 expect(h2h.querySelector('caption')?.textContent).toContain('Team → соперник');
 const row=h2h.querySelector('tr[title]')!;
 expect(row.getAttribute('title')).toContain('Other 90:80 Team (Home : Away)');
 expect(row.textContent).toContain('80:90');
 expect(row.textContent).toContain('Away');
 expect(h2h.querySelector('thead')?.textContent).toContain('Pace40');
});


it('NBA player ratings use official values without changing traditional stats or PBP seconds',async()=>{
 const data=rosterFixture();data.ratings_source='NBA_OFFICIAL';
 const player=data.teams.home.players[0];
 player.onoff={on:{seconds_on:1200,ortg:999,drtg:998},off:{seconds_off:600,ortg:997,drtg:996},net_onoff:888} as any;
 player.official_onoff={on:{ortg:111,drtg:117,net_rtg:-6},off:{ortg:94.5,drtg:106.8,net_rtg:-12.3},net_onoff:6.3} as any;
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({available:true,data})})));
 render(<PlayersSection base="/api/v2/games/nba/2027/official" window="season" side="all" finished={false}/>);
 const row=(await screen.findByText('home0')).closest('tr')!;
 expect(row.cells[11].textContent).toBe('1200');expect(row.cells[12].textContent).toBe('600');
 expect(row.cells[13].textContent).toBe('111.0 / 117.0');expect(row.cells[14].textContent).toBe('94.5 / 106.8');
 expect(row.textContent).not.toContain('999.0');
 const missing=(await screen.findByText('home1')).closest('tr')!;
 expect(missing.cells[13].textContent).toBe('- / -');
});


it('labels official NBA team ratings separately from PBP history without adding columns',()=>{
 const game={league_id:20,league:'NBA',season:'2027',game_id:'prior',game_date:'2026-10-23',opponent:'Other',side:'home',points:100,opp_points:90,result:'W',quality:'A',reason_codes:[],quarters:{},opponent_quarters:{},counts:{}};
 const form={identity:{league_id:20,league:'NBA',season:'2027',game_id:'target'},available:true,data:{teams:{home:{team_name:'Utah Jazz',history:[game],recent_games:[game],splits:{}},away:null},h2h_games:[]}} as unknown as CenterBlock<TeamFormData>;
 const profile={identity:form.identity,available:true,data:{teams:{home:{team_name:'Utah Jazz',source:'NBA_OFFICIAL_PROFILE_V2',overview:{gp:1,pts:100,opp_pts:90,ortg:108.3,drtg:117.5,net_rtg:-9.2,pace48_shared:103},paired_rates:{ortg:{quality:'A',games_used:1}},profile_context:{ratings_source:'NBA_OFFICIAL',target_season:'2027',source_seasons:['2027'],season_stat_membership:'regular_season',fallback:false}}}}} as unknown as CenterBlock<PrematchData>;
 render(<TeamFormSection read={{data:form,error:''}} homeProfile={{data:profile,error:''}} league="nba" venues={{home:'all',away:'all'}} onVenueChange={vi.fn()}/>);
 const home=screen.getByTestId('team-form-home');
 expect(screen.getByTestId('profile-source-home').textContent).toContain('NBA Official');
 expect(screen.getByTestId('pace-basis-home').textContent).toContain('Recent Games');
 expect(home.querySelectorAll('.mc-kpi-table th')).toHaveLength(9);
 expect(home.querySelector('.mc-kpi-table')?.textContent).toContain('108.3');
 expect(home.querySelector('.mc-window-table')?.textContent).toContain('100.0');
});


it('converts audited Edey OFF ratings at shared NBA pace without inventing missing counts',()=>{
 const h=rosterFixture().teams.home.lineup_history!;
 h.stints=[{...h.stints[0],seconds:3149,points_for:111,points_against:132,off_possessions:114,def_possessions:115}];
 const r=calculateLineupHistory(h),p=lineupPointsEquivalent(r);
 expect(r.ortg).toBeCloseTo(97.368421);expect(r.drtg).toBeCloseTo(114.782609);
 expect(r.net).toBeCloseTo(-17.414188);expect(r.pace).toBeCloseTo(104.718958);
 expect(p.for).toBeCloseTo(101.963196);expect(p.against).toBeCloseTo(120.199152);
 expect(p.for).not.toBeCloseTo(111*2880/3149); // Shared possessions, not a direct time extrapolation.
 h.regulation=40;expect(lineupPointsEquivalent(calculateLineupHistory(h)).for).toBeCloseTo(p.for!*40/48);
 h.stints[0].def_possessions=null;expect(lineupPointsEquivalent(calculateLineupHistory(h))).toEqual({for:null,against:null});
 h.stints[0].def_possessions=115;h.stints[0].points_for=null;
 expect(lineupPointsEquivalent(calculateLineupHistory(h)).for).toBeNull();
 expect(lineupPointsEquivalent(calculateLineupHistory(h)).against).not.toBeNull();
 h.stints[0].points_for=0;expect(lineupPointsEquivalent(calculateLineupHistory(h)).for).toBe(0);
 h.stints[0].seconds=0;expect(lineupPointsEquivalent(calculateLineupHistory(h))).toEqual({for:null,against:null});
 expect(lineupPointsEquivalent(calculateLineupHistory(undefined))).toEqual({for:null,against:null});
});
