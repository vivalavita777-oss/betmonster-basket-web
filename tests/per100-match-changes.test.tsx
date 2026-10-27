import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {MatchChanges} from '@/components/per100/MatchChanges';
vi.mock('@/components/per100/Per100Shell',()=>({useLocale:()=>({t:(ru:string)=>ru,lang:'ru'})}));
vi.mock('@/components/per100/MatchCenter',()=>({useRead:()=>({error:'',data:{data:{total:2,next_before:null,events:[
 {id:1,kind:'roster',initial:true,observed_at:'2026-10-27T11:00:00Z',state:{home:{type:'expected',players:[{player_id:'1',name:'Current Starter',status:'AVAILABLE',starter:true},{player_id:'2',name:'Excluded Player',status:'OUT',starter:false}]},away:{type:'expected',players:[]}}},
 {id:2,kind:'market_models',initial:true,observed_at:'2026-10-27T11:01:00Z',state:{models:{stage:'expected',m2:{total:230,spread:4},m4:{total:228,spread:3}},line:{main:{totals:{line:231.5,O:1.9,U:1.9}}}}}
]}}})}));
afterEach(cleanup);
it('shows unified roster and observed Moscow time without provider labels',()=>{
 render(<MatchChanges base="/test" finished={false} names={{home:'Home',away:'Away'}}/>);
 expect(screen.getAllByText(/Current Starter/).length).toBeGreaterThan(0);
 expect(screen.getByText(/27.10.2026, 14:00:00/)).toBeTruthy();
 expect(screen.queryByText(/Rotowire|NBA.com|injury report/i)).toBeNull();
});
it('keeps lines and M2 M4 in the separate compact subtab',()=>{
 render(<MatchChanges base="/test" finished={false} names={{home:'Home',away:'Away'}}/>);
 fireEvent.click(screen.getByText('Линия и расчёты'));
 expect(screen.getByText('M2')).toBeTruthy();expect(screen.getByText('M4')).toBeTruthy();
 expect(screen.getByText('231.5')).toBeTruthy();expect(screen.queryByText('Current Starter')).toBeNull();
});
