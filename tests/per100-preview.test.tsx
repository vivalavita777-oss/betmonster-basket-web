import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
vi.mock('@/components/per100/MatchCenter',()=>({useRead:vi.fn()}));
import {PreviewContent,previewModelCharts,type PreviewDocument} from '@/components/per100/MatchPreview';
import {MatchReview,savedPreviewForecast} from '@/components/per100/MatchReview';
import {useRead} from '@/components/per100/MatchCenter';
import type {GameSummary,ModelsData} from '@/lib/per100/types';
afterEach(cleanup);
const doc:PreviewDocument={schema:'MATCH_PREVIEW_V1',title:'Бавария — Барселона',subtitle:'Состав и отрезки',authored_at:'2026-10-27T15:00:00Z',as_of:'2026-10-27T14:00:00Z',decision:'Наблюдение',summary:['Условный разбор'],glossary:[['ТМ','Тотал меньше']],sections:[{key:'markets',title:'Рынки',columns:['Линия','Цена'],rows:[[174.5,1.9]]},{key:'models',title:'Модели',text:['<script>Это текст, не HTML</script>']} ]};
test('two layouts retain content and display timestamps instead of warning banners',()=>{
 render(<PreviewContent data={{available:true,preview:doc,started:true,stale_reasons:['Состав изменился'],entry_conditions_active:false,timings:{model_calculated_at:'2026-10-27T13:00:00Z',market_captured_at:'2026-10-27T14:00:00Z'}}}/>);
 expect(screen.queryByText(/Матч уже начался|Требуется обновление разбора|условия входа приостановлены/)).toBeNull();
 expect(screen.getByText('Расчёт в разборе')).toBeTruthy();
 expect(screen.getByText('27.10.2026, 16:00:00 МСК')).toBeTruthy();
 expect(screen.getByText('27.10.2026, 17:00:00 МСК')).toBeTruthy();
 expect(screen.getByText('174.5')).toBeTruthy();
 expect(screen.queryByText('Модели')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Подробно'}));
 expect(screen.getByText('Модели')).toBeTruthy();expect(document.querySelector('script')).toBeNull();
});
test('missing source times remain unknown and saved numeric cells drive visuals',()=>{
 const data={...doc,sections:[{key:'models',title:'Модели',columns:['Модель','Home','Away','Total'],rows:[['M2',0,null,170],['M4',84,90,174]]}]};
 expect(previewModelCharts(data)[0].series[0].values).toEqual([0,84]);
 expect(previewModelCharts(data)[0].series[1].values).toEqual([null,90]);
 render(<PreviewContent data={{available:true,preview:data,stale_reasons:[]}}/>);
 expect(screen.getAllByRole('img')).toHaveLength(2);
 expect(screen.getByText('0.0')).toBeTruthy();
 expect(screen.getByText('Линия обновлена').parentElement?.textContent).toContain('—');
});
test('default preview uses the shared header with saved M2 without loading player aggregates',()=>{
 const models={variants:[{stage:'EXPECTED',models:{m2:{home:90.3,away:95.6},m4:{home:87.2,away:91.6}}}]} as unknown as ModelsData;
 vi.mocked(useRead).mockImplementation(((url:string|null)=>({error:'',data:url?.includes('/models')?{data:models}:url?.includes('/markets')?{data:{rows:[]}}:url?.endsWith('/preview')?{available:true,preview:doc,stale_reasons:[]}:null})) as typeof useRead);
 const game={game_id:'74',home_team:'Bayern Munich',away_team:'Barcelona',status:'scheduled'} as GameSummary['game'];
 const view=render(<MatchReview base="/api/v2/games/euroleague/2027/74" game={game} league="euroleague" season="2027" flow={null} flowAvailable={false} onFlowActive={()=>{}}/>);
 expect(screen.getByRole('tab',{name:'Разбор матча'}).getAttribute('aria-selected')).toBe('true');
 expect(view.container.querySelector('[data-result=home]')?.textContent).toBe('90.3');
 expect(view.container.querySelector('[data-result=away]')?.textContent).toBe('95.6');
 expect(screen.getByRole('group',{name:'Расчёт матча'})).toBeTruthy();
 expect(vi.mocked(useRead).mock.calls.some(([url])=>String(url).includes('/players?'))).toBe(false);
 fireEvent.click(screen.getByRole('tab',{name:'Состав и сценарий'}));
 expect(screen.getByRole('tab',{name:'Состав и сценарий'}).getAttribute('aria-selected')).toBe('true');
 expect(savedPreviewForecast(models,'m4')?.home_pts).toBe(87.2);
});
test('unpublished and locked previews have explicit states',()=>{
 const v=render(<PreviewContent data={{available:false,preview:null,stale_reasons:[]}}/>);
 expect(screen.getByText('Редакторский разбор пока не опубликован.')).toBeTruthy();
 v.rerender(<PreviewContent data={{available:false,preview:null,stale_reasons:[],access_required:true}}/>);
 expect(screen.getByRole('link',{name:'Личный кабинет'}).getAttribute('href')).toBe('/account');
});


test('missing saved models settle to unavailable without waiting for player aggregates',()=>{
 vi.mocked(useRead).mockImplementation(((url:string|null)=>({error:'',data:url?.includes('/models')?{data:{variants:[]}}:url?.includes('/markets')?{data:{rows:[]}}:url?.endsWith('/preview')?{available:false,preview:null,stale_reasons:[]}:null})) as typeof useRead);
 const game={game_id:'74',home_team:'Bayern Munich',away_team:'Barcelona',status:'scheduled'} as GameSummary['game'];
 render(<MatchReview base="/api/v2/games/euroleague/2027/74" game={game} league="euroleague" season="2027" flow={null} flowAvailable={false} onFlowActive={()=>{}}/>);
 expect(screen.getByText('Для этой выборки полный расчёт недоступен.')).toBeTruthy();
 expect(screen.queryByText('Загрузка расчёта…')).toBeNull();
 expect(document.querySelectorAll('.market-tile')).toHaveLength(4);
 expect([...document.querySelectorAll('[data-result]')].map(n=>n.textContent)).toEqual(['—','—','—','—']);
});


test.each([['nba','0022600131'],['euroleague','74'],['acb-liga','105405'],['nbl','330000034']])('shared forecast remains available in %s when no preview is published',(league,gameId)=>{
 const models={variants:[{stage:'EXPECTED',models:{m2:{home:118.0,away:121.6},m4:{home:114.2,away:118.4}}}]} as unknown as ModelsData;
 vi.mocked(useRead).mockImplementation(((url:string|null)=>({error:'',data:url?.includes('/models')?{data:models}:url?.includes('/markets')?{data:{rows:[{period:'FT',market:'moneyline',side:'HOME',odds:1.77},{period:'FT',market:'moneyline',side:'AWAY',odds:2.05}]}}:url?.endsWith('/preview')?{available:false,preview:null,stale_reasons:[]}:null})) as typeof useRead);
 const game={game_id:gameId,home_team:'Home team',away_team:'Away team',status:'scheduled'} as GameSummary['game'];
 const v=render(<MatchReview base={'/api/v2/games/'+league+'/2027/'+gameId} game={game} league={league} season="2027" flow={null} flowAvailable={false} onFlowActive={()=>{}}/>);
 expect(screen.getByText('Редакторский разбор пока не опубликован.')).toBeTruthy();
 expect(v.container.querySelector('[data-result=home]')?.textContent).toBe('118.0');
 expect(v.container.querySelector('[data-result=away]')?.textContent).toBe('121.6');
 expect(v.container.querySelector('.ml-odd')?.textContent).toBe('1.77');expect(screen.getByText('2.05')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:/^M4$/}));
 expect(v.container.querySelector('[data-result=home]')?.textContent).toBe('114.2');
 expect(v.container.querySelector('[data-result=away]')?.textContent).toBe('118.4');
});


const nbaTabs=['preview','roster','markets','form','segments','players','changes','sources','flow'];
function savedWaitingRosterRead(){
 const models={variants:[{stage:'EXPECTED',source:'calculation_exp',generated_at:'2026-10-27T20:15:32Z',models:{m2:{home:118,away:121.6},m4:{home:114.2,away:118.4}}}]} as unknown as ModelsData;
 const players={identity:{game_id:'0022600131'},data:{teams:{},roster_sync:{status:'WAITING_RECALC'},m2_scenario:{available:false,source:'different_seed',generated_at:'later_seed',fingerprint:'roster-revision'}}};
 vi.mocked(useRead).mockImplementation(((url:string|null)=>({error:'',data:url?.endsWith('/models')?{data:models}:url?.endsWith('/markets')?{data:{rows:[{period:'FT',market:'moneyline',side:'HOME',odds:1.77},{period:'FT',market:'moneyline',side:'AWAY',odds:2.05}]}}:url?.includes('/players?')?players:url?.endsWith('/preview')?{available:false,preview:null,stale_reasons:[]}:null})) as typeof useRead);
 return {game_id:'0022600131',home_team:'Lakers',away_team:'Portland',status:'scheduled'} as GameSummary['game'];
}
test.each(nbaTabs)('saved M2/M4 and quotes remain visible on direct %s tab with WAITING_RECALC',(initialTab)=>{
 const game=savedWaitingRosterRead();const v=render(<MatchReview base="/api/v2/games/nba/2027/0022600131" game={game} league="nba" season="2027" flow={<div>Flow</div>} flowAvailable onFlowActive={()=>{}} initialTab={initialTab}/>);
 expect(v.container.querySelector('[data-result=home]')?.textContent).toBe('118.0');
 expect(v.container.querySelector('[data-result=away]')?.textContent).toBe('121.6');
 expect(screen.getByText(/Сохранённый M2/)).toBeTruthy();expect(screen.getByText(/27.10.2026, 23:15 МСК/)).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:/^M4$/}));
 expect(v.container.querySelector('[data-result=home]')?.textContent).toBe('114.2');
 expect(v.container.querySelector('[data-result=away]')?.textContent).toBe('118.4');
 expect(v.container.querySelector('.ml-odd')?.textContent).toBe('1.77');
 expect(vi.mocked(useRead).mock.calls.filter(([url])=>String(url).includes('/models')).every(([url])=>String(url).endsWith('/models'))).toBe(true);
});
test('changing tabs never switches a saved model into the blocked roster recalculation branch',()=>{
 const game=savedWaitingRosterRead();const v=render(<MatchReview base="/api/v2/games/nba/2027/0022600131" game={game} league="nba" season="2027" flow={<div>Flow</div>} flowAvailable onFlowActive={()=>{}}/>);
 for(const name of ['Состав и сценарий','Линия БК','Форма команд','Отрезки','Игроки подробно','Изменения состава и линии','Данные и методика','Game Flow','Разбор матча']){
  fireEvent.click(screen.getByRole('tab',{name}));
  expect(v.container.querySelector('[data-result=home]')?.textContent).toBe('118.0');
  expect(v.container.querySelector('.ml-odd')?.textContent).toBe('1.77');
 }
 fireEvent.click(screen.getByRole('button',{name:'Расчёт по составу'}));
 expect(v.container.querySelector('[data-result=home]')?.textContent).toBe('—');
 fireEvent.click(screen.getByRole('button',{name:/^M2$/}));
 expect(v.container.querySelector('[data-result=home]')?.textContent).toBe('118.0');
});
