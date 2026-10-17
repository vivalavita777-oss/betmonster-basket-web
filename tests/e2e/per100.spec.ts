import {test,expect} from '@playwright/test';
import fs from 'node:fs';
test.setTimeout(120000);
const screenshots=process.env.PER100_SCREENSHOT_DIR || 'docs/per100/screenshots';
test.beforeAll(()=>fs.mkdirSync(screenshots,{recursive:true}));

async function selectScheduleDate(page:import('@playwright/test').Page,value:string){
 await expect(page.locator(`select[aria-label="Date"] option[value="${value}"]`)).toHaveCount(1,{timeout:30000});
 await page.getByLabel('Date').selectOption(value);
}

async function waitForSchedule(page:import('@playwright/test').Page){
 await page.locator('.schedule, .empty').first().waitFor({state:'visible',timeout:30000});
}

test('home preserves concept and RU/EN navigation',async({page},info)=>{
 await page.goto('/');await expect(page.getByRole('heading',{name:'Баскетбол, измеренный каждым владением.'})).toBeVisible();
 await page.screenshot({path:`${screenshots}/home-${info.project.name}.png`,fullPage:true});
 await page.getByLabel('Language').selectOption('en');await expect(page.getByRole('heading',{name:'Basketball measured at possession level.'})).toBeVisible();
 await page.getByRole('button',{name:'View schedule'}).click();await expect(page).toHaveURL(/schedule/);
});

test('real game52 flow, interval drill and ASOF',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/games/euroleague/2027/52?lang=ru');
 await expect(page.getByRole('heading',{name:'Valencia — Maccabi Tel Aviv'})).toBeVisible();
 await expect(page.getByText('88 : 91',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Q1:0-200',exact:true})).toBeVisible({timeout:60000});
 await page.getByRole('button',{name:'MATCH',exact:true}).click();
 await expect(page.getByText('76',{exact:true}).first()).toBeVisible();
 await expect(page.getByText('75',{exact:true}).first()).toBeVisible();
 await page.getByRole('button',{name:'Q1',exact:true}).click();
 await expect(page.getByText(/Target game excluded|Целевой матч исключён/).first()).toBeVisible();
 await page.screenshot({path:`${screenshots}/game52-${info.project.name}.png`,fullPage:true});
 await page.screenshot({path:`${screenshots}/game52-viewport-${info.project.name}.png`});
 await page.getByRole('button',{name:'Q1:0-200',exact:true}).click();
 await expect(page.getByTestId('drill-down')).toBeVisible();
 await page.getByTestId('drill-down').getByRole('button',{expanded:false}).first().click();
 await expect(page.getByTestId('drill-down').locator('tbody tr').first()).toBeVisible({timeout:30000});
 await page.getByTestId('drill-down').getByRole('button',{name:'PBP Events',exact:true}).click();
 await expect(page.getByTestId('drill-down').locator('tbody tr').first()).toBeVisible();
 await page.getByRole('button',{name:'2:00',exact:true}).click();
 await expect(page.getByRole('button',{name:'Q1:0-120',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'5:00',exact:true}).click();
 await expect(page.getByRole('button',{name:'Q1:0-300',exact:true})).toBeVisible();
 await expect(page.getByText(/Target game excluded|Целевой матч исключён/).first()).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 expect(errors).toEqual([]);
});

test('all-league Schedule uses the visitor date, status fallback and SQL status filters',async({page},info)=>{
 const errors:string[]=[];const scheduleRequests:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(request.url().includes('/api/backend/api/v2/schedule?'))scheduleRequests.push(request.url())});
 await page.goto('/schedule?lang=ru');
 const localContext=await page.evaluate(()=>{
  const now=new Date();
  return {date:`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone};
 });
 await expect(page.getByLabel('Date')).toHaveValue(localContext.date);
 await expect(page.getByLabel('League')).toHaveValue('');
 await expect(page.getByLabel('Season')).toHaveValue('');
 await expect(page.getByRole('button',{name:'Live + предстоящие'})).toHaveClass(/active/);
 await expect.poll(()=>scheduleRequests.some(url=>{const query=new URL(url).searchParams;return query.get('date')===localContext.date&&query.get('timezone')===localContext.timezone})).toBeTruthy();
 await waitForSchedule(page);

 await selectScheduleDate(page,'2026-10-16');
 await expect(page.locator('.schedule .game')).toHaveCount(7);
 await expect(page.getByText(/Список лиг временно недоступен|League list is temporarily unavailable/)).toHaveCount(0);
 await expect(page.locator('a.game[href="/games/euroleague/2027/57"]')).toContainText('Zalgiris');
 await expect(page.locator('a.game[href="/games/nbl/2027/330000032"]')).toContainText('Tasmania JackJumpers');
 await expect(page.locator('.tag.red')).toHaveCount(0);
 await page.screenshot({path:`${screenshots}/phase2v-schedule-2026-10-16-${info.project.name}.png`,fullPage:true});

 await page.getByRole('button',{name:'Все',exact:true}).click();
 await expect(page.locator('.schedule .game')).toHaveCount(7);
 await page.getByRole('button',{name:'Live',exact:true}).click();
 await expect(page.locator('.empty')).toContainText('На выбранную дату матчей нет');
 await page.getByRole('button',{name:'Предстоящие',exact:true}).click();
 await expect(page.locator('.empty')).toContainText('На выбранную дату матчей нет');
 await page.getByRole('button',{name:'Завершённые',exact:true}).click();
 await expect(page.locator('.schedule .game')).toHaveCount(7);

 await page.getByRole('button',{name:'Live + предстоящие'}).click();
 await selectScheduleDate(page,'2026-10-17');
 await expect(page.locator('.schedule .game')).toHaveCount(2);
 await expect(page.locator('a.game[href="/games/nbl/2027/330000034"]')).toContainText('scheduled');
 await expect(page.locator('a.game[href="/games/nbl/2027/330000034"]')).toContainText('Sydney Kings');
 await page.screenshot({path:`${screenshots}/phase2v-schedule-2026-10-17-${info.project.name}.png`,fullPage:true});
 await page.screenshot({path:`${screenshots}/phase2v-schedule-2026-10-17-viewport-${info.project.name}.png`});

 const availableDates=await page.locator('select[aria-label="Date"] option').evaluateAll(options=>options.map(option=>(option as HTMLOptionElement).value).filter(value=>/^\d{4}-\d{2}-\d{2}$/.test(value)).sort());
 const latestDate=availableDates.at(-1);
 expect(latestDate).toBeTruthy();
 await page.getByLabel('Date').selectOption(latestDate!);
 await page.getByRole('button',{name:'Следующий день'}).click();
 const [year,month,day]=latestDate!.split('-').map(Number);
 const expectedEmptyDate=new Date(Date.UTC(year,month-1,day+1)).toISOString().slice(0,10);
 await expect(page.getByLabel('Date')).toHaveValue(expectedEmptyDate);
 await expect(page.locator('.empty')).toContainText('На выбранную дату матчей нет');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 expect(errors).toEqual([]);
 expect(scheduleRequests.some(url=>new URL(url).searchParams.get('status')==='live')).toBeTruthy();
 expect(scheduleRequests.some(url=>new URL(url).searchParams.get('status')==='scheduled')).toBeTruthy();
 expect(scheduleRequests.some(url=>new URL(url).searchParams.get('status')==='finished')).toBeTruthy();
 expect(scheduleRequests.some(url=>new URL(url).searchParams.get('status')==='all')).toBeTruthy();
});

test('Schedule links open EuroLeague, ACB and NBL summaries',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const matches=[
  {date:'2026-10-16',href:'/games/euroleague/2027/57',home:'Zalgiris — Anadolu Efes'},
  {date:'2026-09-26',href:'/games/acb-liga/2027/105375',home:'Bilbao — Manresa'},
  {date:'2026-09-27',href:'/games/acb-liga/2027/105382',home:'Valencia — Forca Lleida'},
  {date:'2026-10-17',href:'/games/nbl/2027/330000034',home:'Sydney Kings — Perth Wildcats'},
 ];
 for(const match of matches){
  await page.goto('/schedule?lang=ru');
  await waitForSchedule(page);
  await expect(page.getByText(/Список лиг временно недоступен|League list is temporarily unavailable/)).toHaveCount(0);
  await selectScheduleDate(page,match.date);
  const card=page.locator(`a.game[href="${match.href}"]`);
  await expect(card).toBeVisible({timeout:30000});
  if(match.date==='2026-09-26')await page.screenshot({path:`${screenshots}/phase2v-schedule-acb-${info.project.name}.png`,fullPage:true});
  await card.click();
  await expect(page).toHaveURL(new RegExp(match.href.replaceAll('/','\\/')));
  await expect(page.getByRole('heading',{name:match.home,exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 }
 expect(errors).toEqual([]);
});

test('Schedule pagination follows API offsets without gaps, duplicates or stale offsets after date changes',async({page})=>{
 const scheduleRequests:string[]=[];
 const makeGame=(number:number,status='finished')=>({
  identity:{league_id:102,league:'Euroleague',slug:'euroleague',season:'2027',game_id:`mock-${number}`},
  league_id:102,league:'Euroleague',league_slug:'euroleague',season:'2027',game_id:`mock-${number}`,
  game_date:'2026-10-17T12:00:00Z',home_team:`Home ${number}`,away_team:`Away ${number}`,
  home_score:status==='finished'?80:null,away_score:status==='finished'?79:null,status,round:null,
  team_home_q:null,team_away_q:null,has_game_flow_v2:false,has_pbp:false,has_asof:false,has_game_summary:true,
 });
 await page.route('**/api/backend/api/v2/leagues',route=>route.fulfill({json:{leagues:[]}}));
 await page.route('**/api/backend/api/v2/schedule?**',async route=>{
  scheduleRequests.push(route.request().url());
  const query=new URL(route.request().url()).searchParams;
  const requestedStatus=query.get('status');const limit=Number(query.get('limit'));const offset=Number(query.get('offset'));
  let items:ReturnType<typeof makeGame>[]=[];
  if(requestedStatus==='live')items=[makeGame(999,'live')];
  else if(requestedStatus==='all'&&limit===50&&offset===0)items=Array.from({length:50},(_,index)=>makeGame(index+1));
  else if(requestedStatus==='all'&&limit===50&&offset===50)items=[makeGame(51)];
  const selectedDate=query.get('date')||'2026-10-17';
  const response={identity:{league_id:null,league:null,slug:null,season:null},items,available_dates:['2026-10-17','2026-10-18'],limit,offset,
   next_offset:requestedStatus==='all'&&limit===50&&offset===0?50:null,selected_date:selectedDate,
   timezone:query.get('timezone')||'UTC',date_basis:'LOCAL_TIMEZONE',score_basis:'OFFICIAL_BX'};
  await route.fulfill({json:response});
 });
 await page.goto('/schedule?lang=ru');
 await expect(page.locator('.schedule .game')).toContainText('#mock-999');
 await page.getByRole('button',{name:'Все',exact:true}).click();
 await expect(page.locator('.schedule .game')).toHaveCount(50);
 await expect(page.locator('.schedule .game').first()).toContainText('#mock-1');
 await expect(page.locator('.schedule .game').last()).toContainText('#mock-50');
 await page.getByRole('button',{name:/Далее/}).click();
 await expect(page.locator('.schedule .game')).toHaveCount(1);
 await expect(page.locator('.schedule .game').first()).toContainText('#mock-51');
 await page.getByRole('button',{name:/Назад/}).click();
 await expect(page.locator('.schedule .game')).toHaveCount(50);
 await expect(page.locator('.schedule .game').first()).toContainText('#mock-1');
 await page.getByLabel('Date').selectOption('2026-10-18');
 await expect(page.locator('.schedule .game').first()).toContainText('#mock-1');
 expect(scheduleRequests.some(url=>{const query=new URL(url).searchParams;return query.get('date')==='2026-10-18'&&query.get('offset')==='0'})).toBeTruthy();
});

test('NBA 2026-27 season stays a string and games have no unavailable Summary link',async({page},info)=>{
 const errors:string[]=[];const scheduleRequests:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(request.url().includes('/api/backend/api/v2/schedule?'))scheduleRequests.push(request.url())});
 await page.goto('/schedule?lang=ru');
 await waitForSchedule(page);
 await page.getByLabel('League').selectOption('nba');
 await expect(page.locator('select[aria-label="Season"] option[value="2026-27"]')).toHaveCount(1);
 const localTimezone=await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone);
 const nbaDatesResponse=page.waitForResponse(response=>{
  if(!response.url().includes('/api/backend/api/v2/schedule?'))return false;
  const query=new URL(response.url()).searchParams;
  return query.get('league')==='nba'&&query.get('season')==='2026-27'&&query.get('status')==='all'&&query.get('limit')==='1';
 });
 await page.getByLabel('Season').selectOption('2026-27');
 const nbaDates=await (await nbaDatesResponse).json() as {available_dates:string[]};
 await selectScheduleDate(page,nbaDates.available_dates[0]);
 await expect(page.locator('.game[aria-disabled="true"]')).toHaveCount(2);
 await expect(page.locator('a.game[href^="/games/nba/"]')).toHaveCount(0);
 await expect(page.locator('.game[aria-disabled="true"]').first()).toContainText('Карточка матча пока не подключена');
 expect(scheduleRequests.some(url=>{const query=new URL(url).searchParams;return query.get('season')==='2026-27'&&query.get('timezone')===localTimezone})).toBeTruthy();
 await page.screenshot({path:`${screenshots}/phase2v-schedule-nba-${info.project.name}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 expect(errors).toEqual([]);
});

test('visitor timezone determines Schedule calendar grouping',async({browser})=>{
 const cases=[
  {timezone:'UTC',date:'2026-10-16',game:'57',present:true},
  {timezone:'Europe/Moscow',date:'2026-10-16',game:'57',present:true},
  {timezone:'Australia/Sydney',date:'2026-10-16',game:'57',present:false},
  {timezone:'Australia/Sydney',date:'2026-10-17',game:'57',present:true},
  {timezone:'Europe/Moscow',date:'2026-09-26',game:'105375',present:true},
  {timezone:'UTC',date:'2026-09-26',game:'105375',present:true},
  {timezone:'Australia/Sydney',date:'2026-09-26',game:'105375',present:false},
  {timezone:'Australia/Sydney',date:'2026-09-27',game:'105375',present:true},
 ];
 for(const timezone of ['UTC','Europe/Moscow','Australia/Sydney']){
  const context=await browser.newContext({timezoneId:timezone,viewport:{width:1280,height:800}});
  const page=await context.newPage();
  const scheduleRequests:string[]=[];
  page.on('request',request=>{if(request.url().includes('/api/backend/api/v2/schedule?'))scheduleRequests.push(request.url())});
  await page.goto('/schedule?lang=en');
  await waitForSchedule(page);
  const local=await page.evaluate(()=>{const now=new Date();return {date:`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone}});
  await expect(page.getByLabel('Date')).toHaveValue(local.date);
  expect(local.timezone).toBe(timezone);
  await expect.poll(()=>scheduleRequests.some(url=>new URL(url).searchParams.get('date')===local.date&&new URL(url).searchParams.get('timezone')===timezone)).toBeTruthy();
  for(const item of cases.filter(candidate=>candidate.timezone===timezone)){
   const query=new URLSearchParams({date:item.date,timezone,status:'all',limit:'100',offset:'0'});
   query.set('league',item.game==='105375'?'acb-liga':'euroleague');
   query.set('season','2027');
   const response=await page.request.get(`${new URL(page.url()).origin}/api/backend/api/v2/schedule?${query.toString()}`);
   expect(response.status()).toBe(200);
   const payload=await response.json() as {date_basis:string;selected_date:string;timezone:string;items:{game_id:string}[]};
   expect(payload.date_basis).toBe('LOCAL_TIMEZONE');expect(payload.selected_date).toBe(item.date);expect(payload.timezone).toBe(timezone);
   expect(payload.items.some(game=>game.game_id===item.game)).toBe(item.present);
  }
  await context.close();
 }
});

test('game45 OT and opponent-scoring quality, game9 boundary',async({page})=>{
 await page.goto('/games/euroleague/2027/45?lang=ru');
 await expect(page.getByRole('button',{name:'OT1',exact:true})).toBeVisible({timeout:60000});
 await expect(page.locator('.alert')).toContainText('Качество C');
 await page.getByRole('button',{name:'OT1',exact:true}).click();
 await expect(page.getByRole('button',{name:'OT1:0-200',exact:true})).toBeVisible();
 await page.goto('/games/euroleague/2027/9');
 await page.getByRole('button',{name:'Q4',exact:true}).click();
 await page.getByRole('button',{name:'Q4:0-200',exact:true}).click();
 await page.getByTestId('drill-down').getByRole('button',{name:'PBP Events',exact:true}).click();
 await expect(page.getByTestId('drill-down').getByText('1989s',{exact:true}).first()).toBeVisible({timeout:30000});
});

test('universal summary cards render ACB and NBL beside EuroLeague',async({page},info)=>{
 const errors:string[]=[];const apiResponses:{url:string;status:number}[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/'))apiResponses.push({url:r.url(),status:r.status()})});
 const games=[
  {league:'euroleague',season:'2027',id:'57',home:'Zalgiris',away:'Anadolu Efes',score:'70 : 85',status:'finished',quarters:['Q1 · 12:21'],flow:'available'},
  {league:'acb-liga',season:'2027',id:'105375',home:'Bilbao',away:'Manresa',score:'107 : 92',status:'finished',quarters:['Q1 · 19:18'],flow:'api-unavailable'},
  {league:'acb-liga',season:'2027',id:'105382',home:'Valencia',away:'Forca Lleida',score:'100 : 105',status:'finished',quarters:['Q1 · 20:26'],flow:'unpublished'},
  {league:'nbl',season:'2027',id:'330000034',home:'Sydney Kings',away:'Perth Wildcats',score:'— : —',status:'scheduled',quarters:[],flow:'no-analytics'},
 ];
 for(const game of games){
  await page.goto(`/games/${game.league}/${game.season}/${game.id}?lang=ru`);
  await expect(page.getByRole('heading',{name:`${game.home} — ${game.away}`,exact:true})).toBeVisible();
  await expect(page.locator('.per100-score b')).toHaveText(game.score);
  await expect(page.locator('.header')).toContainText(game.status);
  for(const quarter of game.quarters)await expect(page.locator('.pillbar').first()).toContainText(quarter);
  if(game.flow==='available'){
   await expect(page.getByRole('tab',{name:'Game Flow'})).toHaveAttribute('aria-selected','true');
   await expect(page.getByRole('button',{name:'Q1:0-200',exact:true})).toBeVisible({timeout:30000});
   await expect(page.getByText('Загрузка…',{exact:true})).toHaveCount(0,{timeout:30000});
  }else if(game.flow==='api-unavailable'){
   await expect(page.getByTestId('analytics-availability')).toContainText('опубликован');
   await expect(page.getByRole('tab',{name:'Game Flow'})).toHaveCount(0);
  }else if(game.flow==='unpublished'){
   await expect(page.getByTestId('analytics-availability')).toContainText('не опубликован');
   await expect(page.getByRole('tab',{name:'Game Flow'})).toHaveCount(0);
  }else{
   await expect(page.getByTestId('analytics-availability')).toContainText('Аналитические разделы');
   await expect(page.getByRole('tab',{name:'Game Flow'})).toHaveCount(0);
   await expect(page.getByRole('heading',{name:'Команды до матча'})).toHaveCount(0);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
  await page.screenshot({path:`${screenshots}/phase2b-${game.league}-${game.id}-${info.project.name}.png`,fullPage:true});
 }
 const summaryResponses=apiResponses.filter(r=>r.url.includes('/summary'));
 expect(summaryResponses).toHaveLength(games.length);
 expect(summaryResponses.every(r=>r.status===200)).toBeTruthy();
 expect(errors).toEqual([]);
});
