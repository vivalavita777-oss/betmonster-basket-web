import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {LineMarketsSection,useRead} from '@/components/per100/MatchCenter';
import type {CenterBlock,MarketsData,ModelsData} from '@/lib/per100/types';
import {StrictMode} from 'react';

afterEach(()=>{cleanup();vi.unstubAllGlobals()});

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

it('renders saved quotes, preserves missing Edge and changes the actual period rows',async()=>{
 const quote={source:'Fonbet',bookmaker:'Fonbet',market:'total',side:'OVER',line:170.5,odds:1.91,
  quote_at:'2026-10-01T10:00:00Z',freshness:'HISTORICAL',snapshot_kind:'LAST_SAVED',edge:null};
 const markets={status:'CONNECTED',available:true,data:{rows:[{...quote,period:'FT'},{...quote,period:'Q1',line:40.5}],fonbet:{status:'CONNECTED'}}} as unknown as CenterBlock<MarketsData>;
 const models={available:false,status:'SOURCE_MISSING',reason:'NOT_CALCULATED_IN_PER100_DATA',data:{variants:[]}} as unknown as CenterBlock<ModelsData>;
 render(<LineMarketsSection markets={{data:markets,error:''}} models={{data:models,error:''}}/>);
 expect(screen.getByText('170.5')).toBeTruthy();expect(screen.getByText('1.91')).toBeTruthy();
 expect(screen.getByText('NOT_CALCULATED_IN_PER100_DATA')).toBeTruthy();
 expect(screen.getAllByRole('cell').filter(cell=>cell.textContent==='-')).toHaveLength(4);
 fireEvent.change(screen.getByLabelText('Market period'),{target:{value:'Q1'}});
 await waitFor(()=>expect(screen.queryByText('170.5')).toBeNull());
 expect(screen.getByText('40.5')).toBeTruthy();expect(screen.getByText('Q1 · OVER')).toBeTruthy();
});
