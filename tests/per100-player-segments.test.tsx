import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {PlayerSegments} from '@/components/per100/PlayerSegments';

afterEach(()=>{cleanup();vi.unstubAllGlobals()});

function mockRead(){
 const fetch=vi.fn(async(input:string)=>{
  const u=new URL(String(input),'http://test');const q=u.searchParams;
  return {ok:true,json:async()=>({available:true,status:'CONNECTED',data:{team_side:q.get('team_side'),window:q.get('window'),side:q.get('side'),window_sec:q.get('window_sec'),
   columns:['period','start','end','games','seconds_on','seconds_off','points','fgm_2','fga_2','fgm_3','fga_3','ftm','fta','reb','ast','tov'],
   players:[{player_id:'7',player_name:'Player Seven',games:3,metric_games:{},rows:[['Q1',0,300,3,180,120,4,2,3,null,null,0,0,1,2,0]]}],
   sample:{games_available:3,games_saved:3}}})};
 });vi.stubGlobal('fetch',fetch);return fetch;
}

it('shows personal on/off and shots with NBA six-minute choices and lazy details',async()=>{
 const fetch=mockRead();render(<PlayerSegments base="/api/v2/games/nba/2027/test" home="Home" away="Away" nba/>);
 await screen.findByText('4.0');expect(screen.getByText('3.00 / 2.00')).toBeTruthy();
 expect(screen.queryByRole('columnheader',{name:'AST'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/More stats|Ещё показатели/}));expect(screen.getByRole('columnheader',{name:'AST'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'6:00'}));
 await waitFor(()=>expect(fetch.mock.calls.some(c=>String(c[0]).includes('window_sec=360'))).toBe(true));
});

it('does not offer six-minute slices outside NBA',async()=>{
 mockRead();render(<PlayerSegments base="/api/v2/games/euroleague/2027/test" home="Home" away="Away" nba={false}/>);
 await screen.findByText('4.0');expect(screen.queryByRole('button',{name:'6:00'})).toBeNull();
 expect(screen.getByText('— / —')).toBeTruthy();
});
