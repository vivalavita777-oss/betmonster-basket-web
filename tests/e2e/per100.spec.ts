import {test,expect} from '@playwright/test';
import fs from 'node:fs';
test.setTimeout(120000);
const screenshots=process.env.PER100_SCREENSHOT_DIR || 'docs/per100/screenshots';
test.beforeAll(()=>fs.mkdirSync(screenshots,{recursive:true}));

async function selectScheduleDate(page:import('@playwright/test').Page,value:string){
 await expect(page.getByLabel('Date')).toBeEnabled({timeout:30000});
 await page.getByLabel('Date').fill(value);
}

async function waitForSchedule(page:import('@playwright/test').Page){
 await page.locator('.schedule, .empty').first().waitFor({state:'visible',timeout:30000});
}

type ApiScheduleGame={game_id:string;status:string;league_slug:string;season:string;has_game_summary:boolean};
type ScheduleMode='auto'|'all'|'live'|'scheduled'|'finished';

async function readScheduleItems(page:import('@playwright/test').Page,date:string,timezone:string,status:Exclude<ScheduleMode,'auto'>,filters:{league?:string;season?:string}={}){
 const query=new URLSearchParams({date,timezone,status,limit:'50',offset:'0'});
 if(filters.league)query.set('league',filters.league);
 if(filters.season)query.set('season',filters.season);
 const response=await page.request.get(new URL('/api/backend/api/v2/schedule?'+query.toString(),page.url()).toString());
 expect(response.status()).toBe(200);
 return (await response.json() as {items:ApiScheduleGame[]}).items;
}

async function scheduleItemsForMode(page:import('@playwright/test').Page,date:string,timezone:string,mode:ScheduleMode,filters:{league?:string;season?:string}={}){
 if(mode!=='auto')return readScheduleItems(page,date,timezone,mode,filters);
 const [live,scheduled]=await Promise.all([
  readScheduleItems(page,date,timezone,'live',filters),
  readScheduleItems(page,date,timezone,'scheduled',filters),
 ]);
 return live.length||scheduled.length?[...live,...scheduled]:readScheduleItems(page,date,timezone,'finished',filters);
}

async function expectScheduleMatchesApi(page:import('@playwright/test').Page,date:string,timezone:string,mode:ScheduleMode,filters:{league?:string;season?:string}={}){
 const expected=await scheduleItemsForMode(page,date,timezone,mode,filters);
 const expectedIds=expected.map(game=>game.game_id).sort();
 const visibleIds=async()=> (await page.locator('.schedule .game').allTextContents())
  .map(text=>text.match(/#([^\s·]+)/)?.[1]||'').filter(Boolean).sort();
 await expect.poll(visibleIds,{timeout:30000}).toEqual(expectedIds);
 if(!expected.length)await expect(page.locator('.empty')).toContainText(/На выбранную дату матчей нет|No games on the selected date/);
 for(const game of expected){
  const card=page.locator('.schedule .game').filter({hasText:'#'+game.game_id});
  await expect(card).toContainText(game.status);
 }
 return expected;
}

test('Schedule shows a leagues 503 without retrying it',async({page})=>{
 let leaguesCalls=0;
 await page.route('**/api/backend/api/v2/leagues',async route=>{
  leaguesCalls++;
  await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'DATABASE_UNAVAILABLE'}})});
 });
 await page.route('**/api/backend/api/v2/schedule?**',async route=>{
  const query=new URL(route.request().url()).searchParams;
  await route.fulfill({json:{identity:{league_id:null,league:null,slug:null,season:null},items:[],available_dates:[],limit:Number(query.get('limit')),offset:Number(query.get('offset')),next_offset:null,selected_date:query.get('date'),timezone:query.get('timezone'),date_basis:'LOCAL_TIMEZONE',score_basis:'OFFICIAL_BX'}});
 });
 await page.goto('/schedule?lang=en');
 await expect(page.getByText(/League list is temporarily unavailable.*503/)).toBeVisible();
 await expect(page.getByText('No games on the selected date')).toBeVisible();
 await page.waitForTimeout(400);
 expect(leaguesCalls).toBe(1);
});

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

test('Schedule calendar opens on the visitor day and selects one calendar date',async({page,isMobile},info)=>{
 const errors:string[]=[];const requests:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(r.url().includes('/api/backend/api/v2/schedule?'))requests.push(r.url())});
 await page.goto('/schedule?lang=ru');
 const field=page.getByLabel('Date');
 const today=await page.evaluate(()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`});
 await expect(field).toHaveValue(today);
 await expect(field).toHaveAttribute('type','date');
 await expect(page.locator('select[aria-label="Date"]')).toHaveCount(0);
 await waitForSchedule(page);
 await field.click();
 await page.screenshot({path:`${screenshots}/schedule-calendar-${info.project.name}.png`});
 const [year,month,day]=today.split('-').map(Number);
 const nextDate=new Date(Date.UTC(year,month-1,day+1)).toISOString().slice(0,10);
 // Mobile date selection is an OS dialog, outside Playwright's page DOM.
 // Fill the native field there; desktop also exercises popup keyboard selection.
 if(isMobile){await page.keyboard.press('Escape');await field.fill(nextDate)}
 else{await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter')}
 await expect(field).toHaveValue(nextDate);
 await expect.poll(()=>requests.some(url=>new URL(url).searchParams.get('date')===nextDate)).toBe(true);
 await field.fill('2026-12-31');
 await page.getByRole('button',{name:'Следующий день',exact:true}).click();
 await expect(field).toHaveValue('2027-01-01');
 await page.getByRole('button',{name:'Предыдущий день',exact:true}).click();
 await expect(field).toHaveValue('2026-12-31');
 await field.fill('2025-10-05');await expect(field).toHaveValue('2025-10-05');
 await expect.poll(()=>requests.some(url=>new URL(url).searchParams.get('date')==='2025-10-05')).toBe(true);
 await field.fill(today);await waitForSchedule(page);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);
});

test('all-league Schedule uses the visitor date, status fallback and SQL status filters',async({page},info)=>{
 test.setTimeout(240000);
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
 await expectScheduleMatchesApi(page,localContext.date,localContext.timezone,'auto');

 await selectScheduleDate(page,'2026-10-16');
 const timezone=localContext.timezone;
 await expectScheduleMatchesApi(page,'2026-10-16',timezone,'auto');
 await expect(page.getByText(/Список лиг временно недоступен|League list is temporarily unavailable/)).toHaveCount(0);
 await expect(page.locator('a.game[href="/games/euroleague/2027/57"]')).toContainText('Zalgiris');
 await expect(page.locator('a.game[href="/games/nbl/2027/330000032"]')).toContainText('Tasmania JackJumpers');
 await page.screenshot({path:`${screenshots}/phase2v-schedule-2026-10-16-${info.project.name}.png`,fullPage:true});

 await page.getByRole('button',{name:'Все',exact:true}).click();
 await expectScheduleMatchesApi(page,'2026-10-16',timezone,'all');
 await page.getByRole('button',{name:'Live',exact:true}).click();
 await expectScheduleMatchesApi(page,'2026-10-16',timezone,'live');
 await page.getByRole('button',{name:'Предстоящие',exact:true}).click();
 await expectScheduleMatchesApi(page,'2026-10-16',timezone,'scheduled');
 await page.getByRole('button',{name:'Завершённые',exact:true}).click();
 await expectScheduleMatchesApi(page,'2026-10-16',timezone,'finished');

 await page.getByRole('button',{name:'Live + предстоящие'}).click();
 await selectScheduleDate(page,'2026-10-17');
 const oct17=await expectScheduleMatchesApi(page,'2026-10-17',timezone,'auto');
 const nbl=oct17.find(game=>game.game_id==='330000034');
 expect(nbl).toBeTruthy();
 await expect(page.locator('a.game[href="/games/nbl/2027/330000034"]')).toContainText(nbl!.status);
 await expect(page.locator('a.game[href="/games/nbl/2027/330000034"]')).toContainText('Sydney Kings');
 await page.screenshot({path:`${screenshots}/phase2v-schedule-2026-10-17-${info.project.name}.png`,fullPage:true});
 await page.screenshot({path:`${screenshots}/phase2v-schedule-2026-10-17-viewport-${info.project.name}.png`});

 const datesResponse=await page.request.get(`/api/backend/api/v2/schedule?date=${localContext.date}&timezone=${encodeURIComponent(timezone)}&status=all&limit=1`);
 expect(datesResponse.status()).toBe(200);
 const availableDates=(await datesResponse.json() as {available_dates:string[]}).available_dates.sort();
 const latestDate=availableDates.at(-1);
 expect(latestDate).toBeTruthy();
 await page.getByLabel('Date').fill(latestDate!);
 await page.getByRole('button',{name:'Следующий день'}).click();
 const [year,month,day]=latestDate!.split('-').map(Number);
 const expectedEmptyDate=new Date(Date.UTC(year,month-1,day+1)).toISOString().slice(0,10);
 await expect(page.getByLabel('Date')).toHaveValue(expectedEmptyDate);
 const emptyRows=await readScheduleItems(page,expectedEmptyDate,timezone,'all');
 expect(emptyRows).toHaveLength(0);
 await expectScheduleMatchesApi(page,expectedEmptyDate,timezone,'auto');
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
  const localTimezone=await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone);
  await selectScheduleDate(page,match.date);
  await page.getByRole('button',{name:'Все',exact:true}).click();
  const actual=await expectScheduleMatchesApi(page,match.date,localTimezone,'all');
  expect(actual.some(game=>game.game_id===match.href.split('/').at(-1))).toBeTruthy();
  const card=page.locator(`a.game[href="${match.href}"]`);
  await expect(card).toBeVisible({timeout:30000});
  if(match.date==='2026-09-26')await page.screenshot({path:`${screenshots}/phase2v-schedule-acb-${info.project.name}.png`,fullPage:true});
  await card.click();
  await expect(page).toHaveURL(new RegExp(match.href.replaceAll('/','\\/')));
  for(const name of match.home.split(' — '))await expect(page.locator('h1.mc-game-title')).toContainText(name);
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
 await page.getByLabel('Date').fill('2026-10-18');
 await expect(page.locator('.schedule .game').first()).toContainText('#mock-1');
 expect(scheduleRequests.some(url=>{const query=new URL(url).searchParams;return query.get('date')==='2026-10-18'&&query.get('offset')==='0'})).toBeTruthy();
});

test('NBA 2026-27 season stays a string and opens its universal Summary',async({page},info)=>{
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
 await page.getByRole('button',{name:'Все',exact:true}).click();
 const nbaRows=await expectScheduleMatchesApi(page,nbaDates.available_dates[0],localTimezone,'all',{league:'nba',season:'2026-27'});
 expect(nbaRows.every(game=>game.has_game_summary)).toBeTruthy();
 await expect(page.locator('a.game[href^="/games/nba/2026-27/"]')).toHaveCount(nbaRows.length);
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
  {league:'euroleague',season:'2027',id:'57',expectedScore:'70 : 85',kind:'euroleague'},
  {league:'acb-liga',season:'2027',id:'105375',expectedScore:'107 : 92',kind:'acb'},
  {league:'acb-liga',season:'2027',id:'105382',expectedScore:'100 : 105',kind:'acb'},
  {league:'nbl',season:'2027',id:'330000034',kind:'other'},
 ];
 for(const game of games){
  const summaryPath='/api/backend/api/v2/games/'+game.league+'/'+game.season+'/'+game.id+'/summary';
  const summaryResponse=page.waitForResponse(response=>response.url().includes(summaryPath)&&response.status()===200);
  await page.goto(`/games/${game.league}/${game.season}/${game.id}?lang=ru`);
  const payload=await (await summaryResponse).json() as {game:{home_team:string;away_team:string;home_score:number|null;away_score:number|null;status:string;team_home_q:Record<string,number>|null;team_away_q:Record<string,number>|null;has_game_flow_v2:boolean;publication_status:string|null}};
  const actual=payload.game;
  for(const name of [actual.home_team,actual.away_team])await expect(page.locator('h1.mc-game-title')).toContainText(name);
  const score=(actual.home_score??'—')+' : '+(actual.away_score??'—');
  await expect(page.locator('.per100-score b')).toHaveText(game.expectedScore||score);
  await expect(page.locator('.header')).toContainText(actual.status);
  const quarterKeys=[...new Set([...Object.keys(actual.team_home_q||{}),...Object.keys(actual.team_away_q||{})])].sort((a,b)=>Number(a)-Number(b));
  for(const quarter of quarterKeys){
   const label=Number(quarter)>4?'OT'+(Number(quarter)-4):'Q'+quarter;
   await expect(page.locator('.pillbar').first()).toContainText(label+' · '+(actual.team_home_q?.[quarter]??'—')+':'+(actual.team_away_q?.[quarter]??'—'));
  }
  if(game.kind==='euroleague'){
   expect(actual.has_game_flow_v2).toBeTruthy();
   await expect(page.getByRole('tab',{name:'Ход матча',exact:true})).toHaveAttribute('aria-selected','true');
   await expect(page.getByRole('button',{name:'Q1:0-200',exact:true})).toBeVisible({timeout:30000});
   await expect(page.getByText('Загрузка…',{exact:true})).toHaveCount(0,{timeout:30000});
  }else if(game.kind==='acb'){
   const flowResponse=await page.request.get(new URL('/api/backend/api/v2/games/'+game.league+'/'+game.season+'/'+game.id+'/flow?window_sec=200',page.url()).toString());
   expect(flowResponse.status()).toBe(404);
   await expect(page.getByRole('tab',{name:/^(Game Flow|Ход матча)$/})).toHaveCount(0);
   if(actual.publication_status==='PUBLISHED_PARTIAL')await expect(page.getByTestId('analytics-availability')).toContainText('PUBLISHED_PARTIAL');
   else if(actual.has_game_flow_v2)await expect(page.getByTestId('analytics-availability')).toContainText('опубликован');
   else await expect(page.getByTestId('analytics-availability')).toContainText('не опубликован');
  }else{
   await expect(page.getByRole('tab',{name:/^(Game Flow|Ход матча)$/})).toHaveCount(0);
   await page.getByRole('tab',{name:'Форма команд',exact:true}).click();
   await expect(page.getByTestId('team-form-home').locator('.mc-kpi-table')).toBeVisible();
   await expect(page.getByTestId('team-form-away').locator('.mc-kpi-table')).toBeVisible();
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
  await page.screenshot({path:`${screenshots}/phase2b-${game.league}-${game.id}-${info.project.name}.png`,fullPage:true});
 }
 for(const game of games){
  const path='/api/backend/api/v2/games/'+game.league+'/'+game.season+'/'+game.id+'/summary';
  expect(apiResponses.some(response=>response.url.includes(path)&&response.status===200)).toBeTruthy();
 }
 expect(apiResponses.filter(response=>response.status>=500)).toEqual([]);
 expect(errors).toEqual([]);
});


test('Match Center renders real AS-OF profiles, windows, form and player samples across leagues',async({page},info)=>{
 test.setTimeout(240000);
 const errors:string[]=[];const bad:string[]=[];const requests:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>requests.push(r.url()));
 page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)bad.push(r.url()+':'+r.status())});
 for(const game of [{league:'acb-liga',id:'105403'},{league:'euroleague',id:'61'},{league:'nbl',id:'330000034'}]){
  const path=`/api/backend/api/v2/games/${game.league}/2027/${game.id}`;
  await page.goto(`/games/${game.league}/2027/${game.id}?lang=en`);
  const api=await page.request.get(path+'/prematch');expect(api.status()).toBe(200);const payload=await api.json();
  await expect(page.getByTestId('team-profile-card')).toHaveCount(2);
  for(const [index,team] of Object.values(payload.data.teams).entries()){
   const p=team as {team_name:string;overview:{gp:number;ortg:number|null}};
   const card=page.getByTestId('team-profile-card').nth(index);
   await expect(card).toContainText(p.team_name);await expect(card).toContainText('GP '+p.overview.gp);
   if(p.overview.ortg!==null)await expect(card).toContainText(p.overview.ortg.toFixed(1));
  }
  if(game.id==='61'){
   await expect(page.getByRole('tab',{name:'Line Markets',exact:true})).toHaveAttribute('aria-selected','true');
   await expect(page.locator('.per100-score')).not.toContainText('OFFICIAL_BX');
   await expect(page.getByTestId('line-markets')).toContainText('NOT_CALCULATED_IN_PER100_DATA');
  }
  const tenResponse=page.waitForResponse(r=>r.url().includes(path+'/prematch?window=last10&side=all')&&r.status()===200);
  await page.getByTestId('pregame-profiles').getByRole('button',{name:'L10',exact:true}).click();
  const ten=await (await tenResponse).json();expect(ten.data.teams.home.input_game_ids.length).toBeLessThanOrEqual(10);
  expect(ten.data.teams.home.input_game_ids).not.toContain(game.id);
  await expect(page.getByTestId('team-profile-card')).toHaveCount(2);
  const changed=page.waitForResponse(r=>r.url().includes(path+'/prematch?window=last5&side=all')&&r.status()===200);
  await page.getByTestId('pregame-profiles').getByRole('button',{name:'L5',exact:true}).click();
  const l5=await (await changed).json();
  expect(l5.data.teams.home.input_game_ids.length).toBeLessThanOrEqual(5);
  await expect(page.getByTestId('team-profile-card').first()).toContainText('GP '+l5.data.teams.home.overview.gp);
  const venue=page.waitForResponse(r=>r.url().includes(path+'/prematch?window=last5&side=home')&&r.status()===200);
  await page.getByLabel('Profile venue').selectOption('home');await venue;
  const allVenues=page.waitForResponse(r=>r.url().includes(path+'/prematch?window=last5&side=all')&&r.status()===200);
  await page.getByLabel('Profile venue').selectOption('all');await allVenues;
  await expect(page.getByTestId('team-profile-card')).toHaveCount(2);
  await page.getByRole('tab',{name:'Team Form',exact:true}).click();
  const formResponse=await page.request.get(path+'/team-form');const form=await formResponse.json();
  for(const team of Object.values(form.data.teams) as any[])for(const row of team.history){expect(row.game_id).not.toBe(game.id);expect(new Date(row.game_date).getTime()).toBeLessThan(new Date(form.as_of.kickoff).getTime())}
  await expect(page.getByTestId('team-form').locator('tbody tr')).toHaveCount(Object.values(form.data.teams).reduce((sum:number,t:any)=>sum+Math.min(5,t.history.length),0));
  await page.getByLabel('Form window').selectOption('last3');
  await expect(page.getByTestId('team-form').locator('tbody tr')).toHaveCount(Object.values(form.data.teams).reduce((sum:number,t:any)=>sum+Math.min(3,t.history.length),0));
  await expect(page.getByTestId('team-profile-card')).toHaveCount(2);
  expect(await page.getByTestId('team-form').locator('thead').first().evaluate(el=>getComputedStyle(el).display)).toBe('table-header-group');
  if(info.project.name==='mobile'){
   const scroller=page.getByTestId('team-form').locator('.table-scroll').first();
   expect(await scroller.evaluate(el=>el.scrollWidth>el.clientWidth)).toBeTruthy();
   expect(await scroller.evaluate(el=>{el.scrollLeft=100;return el.scrollLeft>0})).toBeTruthy();
   await scroller.evaluate(el=>{el.scrollLeft=0});
  }
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:`${screenshots}/stage3-${game.league}-form-${info.project.name}.png`,fullPage:true});
  await page.getByRole('tab',{name:'Players',exact:true}).click();
  const playersResponse=await page.request.get(path+'/players?window=last5&side=all');const players=await playersResponse.json();
  await expect(page.getByTestId('players').locator('tbody tr').first()).toBeVisible();
  if(await page.getByRole('button',{name:'Pregame AS-OF',exact:true}).count())await page.getByRole('button',{name:'Pregame AS-OF',exact:true}).click();
  for(const team of Object.values(players.data.teams) as any[]){
   expect(team.players.length).toBeGreaterThan(0);
   await expect(page.getByTestId('players')).toContainText(team.players[0].player_name);
  }
  await expect(page.getByTestId('players').locator('thead').first()).toContainText('ON s');
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:`${screenshots}/stage3-${game.league}-players-${info.project.name}.png`,fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 }
 expect(requests.filter(url=>url.includes('/api/v1/'))).toEqual([]);expect(bad).toEqual([]);expect(errors).toEqual([]);
});

test('saved Fonbet and OddsPortal quotes retain source, period and freshness',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 for(const [id,source] of [['57','Fonbet'],['52','Fonbet'],['35','OddsPortal']]){
  await page.goto(`/games/euroleague/2027/${id}?lang=en`);
  await page.getByRole('tab',{name:'Line Markets',exact:true}).click();
  const r=await page.request.get(`/api/backend/api/v2/games/euroleague/2027/${id}/markets`);expect(r.status()).toBe(200);const block=await r.json();
  const rows=block.data.rows.filter((q:any)=>q.source===source&&q.period==='FT');expect(rows.length).toBeGreaterThan(0);
  await page.getByLabel('Market source').selectOption(source);
  if(id==='52'){const shots=page.getByTestId('line-markets').locator('tbody tr').filter({hasText:'2PM_total'});await expect(shots).toHaveCount(2);await expect(shots.first()).toContainText('43.5');await expect(shots.first()).toContainText('1.75');await expect(page.getByTestId('line-markets')).toContainText('DATA_QUALITY_BLOCKED')}
  await expect(page.getByTestId('line-markets').locator('tbody tr')).toHaveCount(Math.min(50,rows.length));
  await expect(page.getByTestId('line-markets').locator('tbody tr').first()).toContainText(rows[0].odds.toFixed(2));
  await expect(page.getByTestId('line-markets')).toContainText('HISTORICAL');
  if(source==='OddsPortal')await expect(page.getByTestId('line-markets')).toContainText('Quote time unknown');
  else{await expect(page.getByTestId('market-hero')).toBeVisible();if(id==='57'){await page.getByLabel('Market period').selectOption('Q1');await expect(page.getByTestId('line-markets').locator('tbody tr').first()).toContainText('Q1');}}
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:`${screenshots}/stage3-${source.toLowerCase()}-${info.project.name}.png`,fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 }
 expect(errors).toEqual([]);
});

test('NBA universal Result and real game players preserve the string season',async({page},info)=>{
 const errors:string[]=[];const bad:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)bad.push(r.url())});
 await page.goto('/games/nba/2026-27/0012600010?lang=en');
 const summaryResponse=await page.request.get('/api/backend/api/v2/games/nba/2026-27/0012600010/summary');expect(summaryResponse.status()).toBe(200);const summary=await summaryResponse.json();
 await expect(page.getByRole('heading',{name:summary.game.home_team+' — '+summary.game.away_team,exact:true})).toBeVisible();
 await expect(page.getByRole('tab',{name:'Result',exact:true})).toHaveAttribute('aria-selected','true');
 await expect(page.locator('.pillbar').first()).toContainText('Q1 · 45:31');
 await expect(page.getByTestId('game-overview').locator('tbody tr').first()).toContainText('124.0');
 await page.getByRole('tab',{name:'Players',exact:true}).click();
 const r=await page.request.get('/api/backend/api/v2/games/nba/2026-27/0012600010/players');const data=await r.json();
 const teams=Object.values(data.data.teams) as any[];
 await expect(page.getByTestId('players').locator('tbody tr')).toHaveCount(teams.reduce((n,t)=>n+t.game_players.length,0));
 for(const team of teams){expect(team.game_players.length).toBeGreaterThan(0);await expect(page.getByTestId('players')).toContainText(team.game_players[0].player_name)}
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:`${screenshots}/stage3-nba-players-${info.project.name}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();expect(errors).toEqual([]);expect(bad).toEqual([]);
});


// Local integration canaries for warning publication, season paging and saved calculations.
test('local revision: warning Flow 52 45 and boundary canary 9',async({page},info)=>{
 test.setTimeout(240000);const errors:string[]=[];const failures:string[]=[];page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});const requests:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
 for(const gameId of ['52','45','9']){
  await page.goto(`/games/euroleague/2027/${gameId}?lang=ru`);
  await expect(page.getByRole('button',{name:'Q1:0-200',exact:true})).toBeVisible({timeout:30000});
  if(gameId!=='9')await expect(page.locator('.mc-flow-warning')).toContainText('SOURCE_WARN');
  await page.getByRole('button',{name:'MATCH',exact:true}).click();
  await expect(page.locator('.per100-metrics').first()).toBeVisible();
  if(gameId==='52')await expect(page.locator('.per100-score')).toContainText('88 : 91');
  if(gameId==='45')await expect(page.locator('.per100-score')).toContainText('97 : 102');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`${screenshots}/local-revision-flow-${gameId}-${info.project.name}.png`,fullPage:true});
 }
 expect(errors).toEqual([]);expect(failures).toEqual([]);expect(requests.some(url=>url.includes('/team-form'))).toBe(false);
});

test('local revision: current-season recent games then paged older seasons and rich H2H',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];const failures:string[]=[];page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/games/acb-liga/2027/105405?lang=ru');
 await page.getByRole('tab',{name:'Форма команд',exact:true}).click();
 const home=page.getByTestId('team-form-home');await expect(home).toBeVisible({timeout:30000});
 const data=await (await page.request.get('/api/backend/api/v2/games/acb-liga/2027/105405/team-form')).json();
 const initial=data.data.teams.home.history.filter((g:{season:string})=>g.season==='2027').slice(0,10);
 await expect(home.locator('.mc-history-table tbody a')).toHaveCount(initial.length);
 await expect(home.locator('.mc-season-row')).toHaveCount(initial.length?1:0);
 await home.getByRole('button',{name:/Показать ещё 10/}).click();
 await expect(home.locator('.mc-history-table tbody a')).toHaveCount(initial.length+10,{timeout:30000});
 await expect(home.locator('.mc-season-row').last()).toContainText('2026');
 const links=await home.locator('.mc-history-table tbody a').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')));
 expect(new Set(links).size).toBe(links.length);
 const savedMetrics=home.getByText('Все сохранённые расчётные метрики этих игр',{exact:true});
 await savedMetrics.click();await expect(home.getByText('OffRtg',{exact:true}).first()).toBeVisible();await savedMetrics.click();
 const recentHeaders=await home.locator('.mc-history-table thead th').allTextContents();
 expect(await page.getByTestId('h2h').locator('thead th').allTextContents()).toEqual(recentHeaders);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`${screenshots}/local-revision-form-${info.project.name}.png`,fullPage:true});
 await page.goto('/games/acb-liga/2027/105375?lang=ru');
 await page.getByRole('tab',{name:'Форма команд',exact:true}).click();
 const h2h=page.getByTestId('h2h');await expect(h2h.locator('tbody a').first()).toBeVisible({timeout:30000});
 const h2hApi=await (await page.request.get('/api/backend/api/v2/games/acb-liga/2027/105375/team-form')).json();
 await expect(h2h.locator('tbody a')).toHaveCount(h2hApi.data.h2h_games.length);
 expect(h2hApi.data.h2h_games.every((g:{counts:{two_pa:number};season:string})=>g.counts.two_pa!==null&&g.season==='2026')).toBe(true);
 await page.screenshot({path:`${screenshots}/local-revision-h2h-${info.project.name}.png`,fullPage:true});
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});

test('local revision: Expected Confirmed and scheduled projections are separate from actual scores',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];const failures:string[]=[];page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/games/acb-liga/2027/105413?lang=ru');
 await page.getByRole('tab',{name:'Расчёты',exact:true}).click();
 const block=page.getByTestId('calculations');await expect(block).toBeVisible();
 await expect(block.getByRole('button',{name:'Подтверждённый состав',exact:true})).toHaveAttribute('aria-pressed','true',{timeout:30000});
 const api=await (await page.request.get('/api/backend/api/v2/games/acb-liga/2027/105413/models')).json();
 const conf=api.data.variants.find((v:{stage:string})=>v.stage==='CONFIRMED').models.m2;
 await expect(block.locator('.mc-calculations-table').first()).toContainText(conf.total.toFixed(1));
 await block.getByRole('button',{name:'Ожидаемый состав',exact:true}).click();
 const exp=api.data.variants.find((v:{stage:string})=>v.stage==='EXPECTED').models.m2;
 await expect(block.locator('.mc-calculations-table').first()).toContainText(exp.total.toFixed(1));
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`${screenshots}/local-revision-calculations-${info.project.name}.png`,fullPage:true});
 await page.goto('/schedule?lang=ru');await selectScheduleDate(page,'2026-10-25');
 await expect(page.locator('.schedule .game').first()).toBeVisible({timeout:30000});
 const schedule=await (await page.request.get('/api/backend/api/v2/schedule?date=2026-10-25&timezone=UTC&status=scheduled')).json();
 const predicted=schedule.items.find((g:{calculation:unknown})=>g.calculation);
 expect(predicted).toBeTruthy();
 await expect(page.locator(`a.game[href="/games/${predicted.league_slug}/${predicted.season}/${predicted.game_id}"]`)).toContainText('Прогноз M2');
 await page.screenshot({path:`${screenshots}/local-revision-schedule-${info.project.name}.png`,fullPage:true});
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});


test('local metrics: Players V4 exposes real ON OFF rates with quality',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];const failures:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});
 await page.goto('/games/euroleague/2027/52?lang=ru');
 await page.getByRole('tab',{name:'Игроки',exact:true}).click();
 await expect(page.getByTestId('players')).toContainText('Kameron Taylor',{timeout:30000});
 const pregame=page.getByRole('button',{name:'Pregame AS-OF',exact:true});if(await pregame.count())await pregame.click();
 const row=page.getByTestId('players').locator('tbody tr').filter({hasText:'Kameron Taylor'}).first();
 await expect(row).toContainText('132.6',{timeout:30000});await expect(row).toContainText('106.0');await expect(row).not.toContainText('C · N=5');
 await expect(page.getByTestId('players')).toContainText('OFF ORtg / DRtg');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`${screenshots}/local-player-v4-${info.project.name}.png`,fullPage:true});
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});

test('integrated Players uses match roster switches, real stints and a separate M2 forecast',async({page},info)=>{
 test.setTimeout(120000);const errors:string[]=[];const failures:string[]=[];const playerRequests:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(r.url())});
 page.on('request',r=>{if(r.url().includes('/players?'))playerRequests.push(r.url())});
 await page.goto('/games/nba/2027/0022600112?lang=ru');
 const loaded=page.waitForResponse(r=>r.url().includes('/nba/2027/0022600112/players?')&&r.status()===200);
 await page.getByRole('tab',{name:'Игроки',exact:true}).click();
 const root=page.getByTestId('players'),forecast=page.getByTestId('m2-scenario-forecast');
 await page.getByTestId('player-m2-scenario').locator('summary').click();
 const response=await loaded;expect(response.status()).toBe(200);
 const api=await response.json();expect(api.data.m2_scenario.available).toBe(true);
 for(const key of ['home_pts','away_pts','total'])await expect(forecast).toContainText(api.data.m2_scenario.baseline[key].toFixed(1),{timeout:30000});
 for(const side of ['home','away']){
  const team=api.data.teams[side],panel=page.getByTestId(`players-team-${side}`);
  expect(team.players.every((p:{gp:number})=>p.gp>0)).toBe(true);
  await expect(panel.locator('tbody tr')).toHaveCount(team.players.length);
  await expect(panel).toContainText('Rotowire');await expect(panel).toContainText('Ожидаемый состав');
  const headers=await panel.locator('thead th').allTextContents();expect(headers).not.toContain('Profile');expect(headers).not.toContain('Sample / quality');
  expect(headers.indexOf('ON s')).toBeLessThan(headers.indexOf('ON ORtg / DRtg'));
 }
 await expect(root).not.toContainText('Последний матч:');await expect(root).not.toContainText('A · N=');
 const before=await forecast.textContent(),requestsBefore=playerRequests.length;
 await page.getByRole('switch',{name:'Utah Jazz: Lauri Markkanen',exact:true}).click();
 await expect(forecast).not.toHaveText(before!);await expect(page.getByTestId('m2-roster-home')).toContainText('240 / 240');
 expect(playerRequests).toHaveLength(requestsBefore);
 await page.getByRole('button',{name:'Вернуть состав из БД',exact:true}).click();await expect(forecast).toHaveText(before!);
 const box=await root.boundingBox();if(info.project.name==='chromium'&&page.viewportSize()!.width>=1400)expect(box!.width).toBeCloseTo(page.viewportSize()!.width-48,0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`reports/players-integrated-m2-${info.project.name}.png`,fullPage:true});
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});

test('live schedule uses the explicit persisted lifecycle and preserves missing scores',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const response=await page.request.get('/api/backend/api/v2/schedule?date=2026-10-25&timezone=Europe%2FMoscow&status=live');
 expect(response.status()).toBe(200);const api=await response.json();
 expect(api.items.every((g:{status:string})=>g.status==='live')).toBe(true);
 await page.goto('/schedule?lang=ru');
 await page.getByLabel('Date').fill('2026-10-25');
 await page.getByRole('button',{name:'Live',exact:true}).click();
 if(api.items.length){
  for(const game of api.items){
   const card=page.locator(`a.game[href="/games/${game.league_slug}/${game.season}/${game.game_id}"]`);
   await expect(card.locator('.tag')).toHaveText('live',{timeout:30000});
   if(game.home_score==null)await expect(card.locator('.score').first()).toHaveText('—');
  }
 }else await expect(page.locator('.game')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`${screenshots}/live-schedule-${info.project.name}.png`,fullPage:true});
 expect(errors).toEqual([]);
});

for(const [league,game] of [['acb-liga','105405'],['euroleague','52'],['nbl','330000034'],['nba','0022600104']]){
 test(`historical segments ${league} use real ASOF aggregates`,async({page},info)=>{
  const errors:string[]=[];const failures:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});
  await page.goto(`/games/${league}/2027/${game}?lang=ru`);
  await page.getByRole('tab',{name:'Отрезки',exact:true}).click();
  const root=page.getByTestId('historical-segments');
  await expect(root.locator('.segCards .segCard').first()).toBeVisible({timeout:30000});
  const rootBox=await root.boundingBox();
  expect(rootBox!.x).toBeGreaterThanOrEqual(0);
  expect(rootBox!.x+rootBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  if(info.project.name==='chromium'&&page.viewportSize()!.width>=1400)expect(rootBox!.width).toBeCloseTo(page.viewportSize()!.width-48,0);
  await root.getByRole('button',{name:'3:20',exact:true}).click();
  const url=`/api/backend/api/v2/games/${league}/2027/${game}/segments?team_side=home&window_sec=200`;
  const response=await page.request.get(url);expect(response.status()).toBe(200);
  const api=await response.json();expect(api.available).toBe(true);
  expect(api.data.provenance.target_game_id).toBe(game);
  expect(api.data.provenance.source_game_ids).not.toContain(game);
  const regulation=api.data.rows.filter((r:{period:string})=>r.period.startsWith('Q'));
  await expect(root.locator('.segCard')).toHaveCount(regulation.length);
  const tableToggle=root.getByText('Все метрики по отрезкам · таблица',{exact:true});
  await tableToggle.click();
  const tableRow=root.locator('.segMetricsTable tbody tr').first();
  for(const [offset,key] of ['seconds','tov','oreb','dreb','ast','fouls'].entries()){
   const cell=tableRow.locator('td').nth(7+offset);
   for(const [index,side] of ['for','against'].entries()){
    const metric=regulation[0][side].display[key];
    await expect(cell.locator('span').nth(index)).toHaveText(metric.value==null?'-':metric.value.toFixed(1));
    await expect(cell.locator('span').nth(index)).toHaveAttribute('title',new RegExp(`N=${metric.games_used}`));
    if(metric.numerator!=null)await expect(cell.locator('span').nth(index)).toHaveAttribute('title',new RegExp('Сумма: '+metric.numerator.toFixed(2)));
   }
  }
  await tableToggle.click();
  if(league==='nba')await expect(root.getByRole('button',{name:'Q1 · 10:00–12:00',exact:true})).toBeVisible();
  await root.locator('.segCard').first().click();
  await expect(root.getByTestId('segment-details')).toContainText('EVENT_TIME');
  await expect(root.getByTestId('segment-details')).toContainText('POSSESSION_END');
  await expect(root.getByTestId('segment-details')).toContainText('OVERLAP');
  await expect(root.getByTestId('segment-details')).toContainText('Медиана длительности, с');
  await expect(root.getByTestId('segment-details')).toContainText('P25 длительности, с');
  await expect(root.getByTestId('segment-details')).toContainText('P75 длительности, с');
  await expect(root.getByTestId('segment-details')).toContainText('Завершение: потеря');
  await root.getByRole('button',{name:'PPP',exact:true}).click();
  await root.getByRole('button',{name:'Четверть',exact:true}).click();
  await expect(root.locator('.segCard')).toHaveCount(4);
  if(league==='acb-liga'){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`${screenshots}/segments-acb-${info.project.name}.png`,fullPage:true})}
  const summary=await (await page.request.get(`/api/backend/api/v2/games/${league}/2027/${game}/summary`)).json();
  await root.getByRole('button',{name:summary.game.away_team,exact:true}).click();
  await expect(root.locator('.segLead').filter({hasText:`${summary.game.away_team} · AS-OF`})).toBeVisible({timeout:30000});
  await root.getByRole('button',{name:'2:00',exact:true}).click();
  await expect.poll(async()=>root.locator('.segCard').count(),{timeout:30000}).toBe(league==='nba'?24:20);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(errors).toEqual([]);expect(failures).toEqual([]);
 });
}

test('historical segments filters use saved window and venue cohorts',async({page},info)=>{
 test.setTimeout(180000);
 const errors:string[]=[];const failures:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});
 await page.goto('/games/euroleague/2027/75?lang=ru');
 await page.getByRole('tab',{name:'Отрезки',exact:true}).click();
 const root=page.getByTestId('historical-segments');
 await expect(root.locator('.segCard').first()).toBeVisible({timeout:30000});
 const tableToggle=root.getByText('Все метрики по отрезкам · таблица',{exact:true});await tableToggle.click();
 const cohorts:Record<string,string[]>={};
 for(const [window,label] of [['season','Season'],['last5','L5'],['last10','L10']]){
  await root.getByRole('group',{name:'Segments window',exact:true}).getByRole('button',{name:label,exact:true}).click();
  for(const [side,sideLabel] of [['all','Overall'],['home','Home'],['away','Away']]){
   await root.getByRole('group',{name:'Segments venue',exact:true}).getByRole('button',{name:sideLabel,exact:true}).click();
   const response=await page.request.get(`/api/backend/api/v2/games/euroleague/2027/75/segments?team_side=home&window_sec=300&window=${window}&side=${side}`);
   expect(response.status()).toBe(200);const api=await response.json();expect(api.available).toBe(true);
   cohorts[`${window}/${side}`]=api.data.sample.game_ids;
   await expect(root.getByTestId('segments-sample')).toContainText(`${label} · ${sideLabel} · N=${api.data.sample.games_available}`,{timeout:30000});
   const data=api.data.rows[0];const cells=root.locator('.segMetricsTable tbody tr').first().locator('td');
   await expect(cells.nth(2)).toHaveText(data.for.display.points.value==null?'-':data.for.display.points.value.toFixed(2));
   const card=root.locator('.segCard').first();
   await expect(card.locator('.segBarRow b').first()).toHaveText(data.for.display.points.value==null?'-':data.for.display.points.value.toFixed(1));
   expect(api.data.provenance.source_game_ids).toEqual(api.data.sample.game_ids);
   expect(api.data.sample.game_ids).not.toContain('75');
  }
 }
 expect(cohorts['season/all'].length).toBeGreaterThan(5);
 expect(cohorts['last5/all']).toEqual(cohorts['season/all'].slice(-5));
 expect(cohorts['last5/home']).toEqual(cohorts['season/home'].slice(-5));
 expect(cohorts['last5/away']).toEqual(cohorts['season/away'].slice(-5));
 expect(cohorts['season/home'].filter(id=>cohorts['season/away'].includes(id))).toEqual([]);
 await root.getByRole('group',{name:'Segments window',exact:true}).getByRole('button',{name:'L5',exact:true}).click();
 await root.getByRole('group',{name:'Segments venue',exact:true}).getByRole('button',{name:'Overall',exact:true}).click();
 await expect(root.getByTestId('segments-sample')).toContainText('L5 · Overall · N=5');
 await page.evaluate(()=>scrollTo(0,0));
 await page.screenshot({path:`${screenshots}/segments-filters-${info.project.name}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});

test('local metrics: NBA Pace48 shared and H2H perspective',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];const failures:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});
 await page.goto('/games/nba/2027/0022600104?lang=ru');
 await page.getByRole('tab',{name:'Форма команд',exact:true}).click();
 const home=page.getByTestId('team-form-home');await expect(home.locator('.mc-kpi-table')).toContainText('Pace48',{timeout:30000});
 const official=await (await page.request.get('/api/backend/api/v2/games/nba/2027/0022600104/prematch?window=season&side=all')).json();
 expect(official.data.teams.home.source).toBe('NBA_OFFICIAL_PROFILE_V2');
 await expect(home.locator('.mc-kpi-table tbody')).toContainText(official.data.teams.home.overview.pace48_shared.toFixed(1),{timeout:30000});
 await expect(home).toContainText('Pace48: N=2');await expect(page.getByTestId('pace-basis-home')).toContainText('2880');
 const h2h=page.getByTestId('h2h');await expect(h2h.locator('h3')).toContainText('Charlotte Hornets — Miami Heat');
 await expect(h2h.locator('caption')).toContainText('Charlotte Hornets → соперник');
 const data=await (await page.request.get('/api/backend/api/v2/games/nba/2027/0022600104/team-form')).json();
 const game=data.data.h2h_games.find((g:{side:string})=>g.side==='away');
 expect(game.perspective_team).toBe('Charlotte Hornets');expect(game.points).toBe(game.away_score);
 const past=h2h.locator('tr').filter({has:page.locator(`a[href$="/${game.game_id}"]`)});await expect(past).toContainText(`${game.points}:${game.opp_points}`);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`${screenshots}/local-nba-pace48-${info.project.name}.png`,fullPage:true});
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});


test('Players real Lakers history excludes one or both players without summing OFF overlaps',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];const failures:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});
 await page.goto('/games/nba/2027/0022600112?lang=ru');
 const loaded=page.waitForResponse(r=>r.url().includes('/nba/2027/0022600112/players?')&&r.status()===200);
 await page.getByRole('tab',{name:'Игроки',exact:true}).click();const api=await (await loaded).json();
 const team=page.getByTestId('players-team-away');const history=team.getByTestId('roster-history');
 const luka=page.getByRole('switch',{name:'Los Angeles Lakers: Luka Dončić',exact:true});
 const reaves=page.getByRole('switch',{name:'Los Angeles Lakers: Austin Reaves',exact:true});
 await expect(luka).toBeVisible({timeout:30000});await expect(reaves).toHaveAttribute('aria-checked','true');
 await expect(team.getByRole('checkbox')).toHaveCount(0);
 const players=api.data.teams.away.players;await expect(team.getByRole('switch')).toHaveCount(players.length);
 const defaults=players.filter((p:any)=>/\bOUT\b/i.test([p.match_roster?.availability,p.match_roster?.injury_status,p.injury_status].join(' '))).map((p:any)=>p.player_id);
 const expected=(ids:string[])=>{
  const rows=api.data.teams.away.lineup_history.stints.filter((r:any)=>!r.players.some((id:string)=>ids.includes(id)));
  const sum=(key:string)=>rows.length&&rows.every((r:any)=>r[key]!=null)?rows.reduce((n:number,r:any)=>n+r[key],0):null;
  const pf=sum('points_for'),pa=sum('points_against'),off=sum('off_possessions'),def=sum('def_possessions');
  return {rows,ortg:pf!=null&&off>0?100*pf/off:null,drtg:pa!=null&&def>0?100*pa/def:null,seconds:sum('seconds')};
 };
 for(const names of [['Luka Dončić'],['Austin Reaves'],['Luka Dončić','Austin Reaves']]){
  await page.getByRole('button',{name:'Вернуть состав из БД',exact:true}).click();
  const ids=names.map(n=>players.find((p:any)=>p.player_name===n).player_id);
  for(const name of names)await page.getByRole('switch',{name:'Los Angeles Lakers: '+name,exact:true}).click();
  const e=expected([...defaults,...ids]);
  await expect(history.locator('.mc-roster-history-metrics b').nth(0)).toHaveText(e.ortg==null?'-':e.ortg.toFixed(1));
  await expect(history.locator('.mc-roster-history-metrics b').nth(1)).toHaveText(e.drtg==null?'-':e.drtg.toFixed(1));
  await expect(history.getByTestId('roster-history-sample')).toContainText(`Отрезки: ${e.rows.length}`);
  if(names.length===2){
   expect(e.seconds).toBe(406);expect(e.ortg).toBeCloseTo(73.333333);expect(e.drtg).toBeCloseTo(146.666667);
   await expect(history.getByTestId('roster-history-sample')).toContainText('6:46');
   await expect(history).toContainText('Малая выборка');
  }
 }
 await team.scrollIntoViewIfNeeded();await page.screenshot({path:`reports/players-real-both-off-${info.project.name}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});


test('NBA Players official ratings keep PBP roster history and other sections intact',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];const failures:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});
 await page.goto('/games/nba/2027/0022600112?lang=ru');
 const loaded=page.waitForResponse(r=>r.url().includes('/nba/2027/0022600112/players?')&&r.status()===200);
 await page.getByRole('tab',{name:'Игроки',exact:true}).click();const api=await (await loaded).json();
 expect(api.data.ratings_source).toBe('NBA_OFFICIAL');
 const home=page.getByTestId('players-team-home');await expect(home).toContainText('NBA Official',{timeout:30000});
 const p=api.data.teams.home.players.find((p:any)=>p.player_id==='1628374');
 const row=home.locator('tbody tr').filter({hasText:'Lauri Markkanen'});const cells=row.locator('td');
 await expect(cells.nth(13)).toHaveText(`${p.official_onoff.on.ortg.toFixed(1)} / ${p.official_onoff.on.drtg.toFixed(1)}`);
 await expect(cells.nth(14)).toHaveText(`${p.official_onoff.off.ortg.toFixed(1)} / ${p.official_onoff.off.drtg.toFixed(1)}`);
 expect(p.official_onoff.on.drtg).toBeCloseTo(117.0,1);expect(p.onoff.on.drtg).toBeCloseTo(117.8,1);
 await expect(cells.nth(11)).toHaveText(p.onoff.on.seconds_on.toFixed(0));
 await expect(home.getByTestId('roster-history-sample')).toContainText('96:00');
 await expect(home.getByTestId('roster-history').locator('.mc-roster-history-metrics b').first()).toHaveText('108.3');
 await page.getByRole('switch',{name:'Utah Jazz: Lauri Markkanen',exact:true}).click();
 await expect(cells.nth(13)).toHaveText(`${p.official_onoff.on.ortg.toFixed(1)} / ${p.official_onoff.on.drtg.toFixed(1)}`);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`reports/players-nba-official-${info.project.name}.png`,fullPage:true});
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});


test('NBA Team Form official Season L5 L10 and venue remain independent from PBP history',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];const failures:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});
 await page.goto('/games/nba/2027/0022600112?lang=ru');
 await page.getByRole('tab',{name:'Форма команд',exact:true}).click();
 const home=page.getByTestId('team-form-home'),away=page.getByTestId('team-form-away');
 await expect(page.getByTestId('profile-source-home')).toContainText('NBA Official',{timeout:30000});
 await expect(home.locator('.mc-kpi-table tbody')).toContainText('108.3');
 await expect(home.locator('.mc-kpi-table tbody')).toContainText('117.5');
 const awayBefore=await away.locator('.mc-kpi-table tbody').innerText();
 const seasonHistory=await home.locator('.mc-window-table tbody').innerText();
 const l5=page.waitForResponse(r=>r.url().includes('/0022600112/prematch?window=last5&side=all')&&r.status()===200);
 await home.getByRole('group',{name:'Окно рейтингов: Utah Jazz'}).getByRole('button',{name:'L5',exact:true}).click();
 const l5data=await (await l5).json();
 expect(l5data.data.teams.home.profile_context.ratings_window).toBe('last5');
 await expect(home.getByRole('button',{name:'L5',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>away.locator('.mc-kpi-table tbody').innerText()).toBe(awayBefore);
 await expect.poll(()=>home.locator('.mc-window-table tbody').innerText()).toBe(seasonHistory);
 const l10=page.waitForResponse(r=>r.url().includes('/0022600112/prematch?window=last10&side=all')&&r.status()===200);
 await away.getByRole('group',{name:'Окно рейтингов: Los Angeles Lakers'}).getByRole('button',{name:'L10',exact:true}).click();
 expect((await (await l10).json()).data.teams.away.source).toBe('NBA_OFFICIAL_PROFILE_V2');
 const venue=page.waitForResponse(r=>r.url().includes('/0022600112/prematch?window=last5&side=home')&&r.status()===200);
 await home.getByRole('group',{name:'Площадка: Utah Jazz',exact:true}).getByRole('button',{name:'HOME',exact:true}).click();
 const slice=await (await venue).json();
 expect(slice.data.teams.home.profile_context.ratings_venue).toBe('home');
 await expect(home.locator('.mc-kpi-table tbody')).toContainText(slice.data.teams.home.overview.ortg.toFixed(1));
 await expect(away.getByRole('button',{name:'L10',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.evaluate(()=>scrollTo(0,0));
 await page.screenshot({path:`reports/nba-team-official-${info.project.name}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});


test('league menu opens independent NBA ACB NBL and EuroLeague calendars without service banners',async({page},info)=>{
 test.setTimeout(180000);
 const errors:string[]=[];const failures:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});
 await page.goto('/schedule?lang=en');
 await expect(page.getByLabel('Language')).toHaveValue('en');
 const nav=page.locator('.per100 .nav');
 await expect(nav.getByRole('button',{name:'Serie A',exact:true})).toHaveCount(0);
 await expect(nav.getByRole('button',{name:'BBL',exact:true})).toHaveCount(0);
 await expect(page.locator('.demo-ribbon')).toHaveCount(0);
 await expect(page.locator('footer')).not.toContainText('Official BX');
 for(const [label,slug] of [['NBA','nba'],['ACB Liga','acb-liga'],['NBL','nbl'],['EuroLeague','euroleague']]){
  await nav.getByRole('button',{name:label,exact:true}).click();
  await expect(page).toHaveURL(new RegExp(`/leagues/${slug}$`));
  await expect(page.getByLabel('League',{exact:true})).toHaveValue(slug);
  await expect(page.getByLabel('Season',{exact:true})).toHaveValue('');
  await expect(nav.getByRole('button',{name:label,exact:true})).toHaveClass('active');
  await expect(nav.locator('button.active')).toHaveCount(1);
  const today=await page.evaluate(()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`});
  await expect(page.getByLabel('Date',{exact:true})).toHaveValue(today);
  await waitForSchedule(page);
  const timezone=await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone);
  await expectScheduleMatchesApi(page,today,timezone,'auto',{league:slug});
  await expect(page.locator('.demo-ribbon')).toHaveCount(0);
 }
 await page.goto('/leagues/euroleague/2027?lang=ru');await waitForSchedule(page);
 await expect(page.getByLabel('League',{exact:true})).toHaveValue('euroleague');
 await expect(page.getByLabel('Season',{exact:true})).toHaveValue('2027');
 await page.goto('/leagues/acb?lang=ru');await waitForSchedule(page);
 await expect(page.getByLabel('League',{exact:true})).toHaveValue('acb-liga');
 await page.mouse.move(0,0);
 await page.screenshot({path:`${screenshots}/league-menu-calendar-${info.project.name}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});


test('Edey roster audit shows points equivalent and restores the full sample',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];const failures:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=500)failures.push(`${r.status()} ${r.url()}`)});
 await page.goto('/games/nba/2027/0022600118?lang=ru');
 const response=page.waitForResponse(r=>r.url().includes('/0022600118/players?')&&r.status()===200);
 await page.getByRole('tab',{name:'Игроки',exact:true}).click();const api=await(await response).json();
 const pregame=page.getByRole('button',{name:'Pregame AS-OF',exact:true});if(await pregame.isVisible())await pregame.click();
 const team=page.getByTestId('players-team-away'),history=team.getByTestId('roster-history');
 const edey=page.getByRole('switch',{name:'Memphis Grizzlies: Zach Edey',exact:true});await expect(edey).toBeVisible();
 // Make the baseline explicit: all available means no required-ON condition.
 for(const toggle of await team.getByRole('switch').all())if(await toggle.getAttribute('aria-checked')==='false')await toggle.click();
 const all=api.data.teams.away.lineup_history.stints;
 const expected=(rows:any[])=>{const sum=(key:string)=>rows.every(r=>r[key]!=null)?rows.reduce((n,r)=>n+r[key],0):null;
  const off=sum('off_possessions'),def=sum('def_possessions'),seconds=sum('seconds');
  const ortg=100*sum('points_for')/off,drtg=100*sum('points_against')/def,pace=(off+def)/2*2880/seconds;
  return {ortg,drtg,pace,pf:ortg*pace/100,pa:drtg*pace/100};};
 const assertValues=async(rows:any[])=>{const e=expected(rows);
  await expect(history.locator('.mc-roster-history-metrics b').nth(0)).toHaveText(e.ortg.toFixed(1));
  await expect(history.locator('.mc-roster-history-metrics b').nth(1)).toHaveText(e.drtg.toFixed(1));
  const pts=history.getByTestId('roster-points-equivalent');
  await expect(pts.locator('b').nth(0)).toHaveText(e.pf.toFixed(1));await expect(pts.locator('b').nth(1)).toHaveText(e.pa.toFixed(1));
 };
 await assertValues(all);await edey.click();await assertValues(all.filter((r:any)=>!r.players.includes('1641744')));
 await expect(history.locator('.mc-roster-change').first()).toContainText('→');
 await history.scrollIntoViewIfNeeded();await page.screenshot({path:`reports/edey-points-${info.project.name}.png`,fullPage:false});
 await edey.click();await assertValues(all);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);expect(failures).toEqual([]);
});

test('roster review mockup uses real stints, separated models and readable segments',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 if(info.project.name==='chromium')await page.setViewportSize({width:1760,height:1000});
 await page.goto('file:///'+process.cwd().replaceAll('\\','/')+'/docs/per100/match-center-roster-review.html');
 await expect(page.locator('#impact-away')).toContainText('97.4');
 const assertHeader=async()=>{
  const raw=await page.evaluate(()=>(window as any).eval('({teams:DATA.teams,excluded,c:DATA.m2_scenario.calibration})'));
  const ratings=(side:string)=>{const rows=raw.teams[side].lineup_history.stints.filter((r:any)=>!r.players.some((id:string)=>raw.excluded[side].includes(id)));
   const sum=(key:string)=>rows.reduce((n:number,r:any)=>n+r[key],0),off=sum('off_possessions'),def=sum('def_possessions');
   return {ortg:sum('points_for')/off*100,drtg:sum('points_against')/def*100,pace:(off+def)/2*2880/sum('seconds')};};
  const h=ratings('home'),a=ratings('away'),c=raw.c,pace=Math.max(c.pace_min*1.2,Math.min(c.pace_max*1.2,h.pace*c.pace_home_w+a.pace*c.pace_away_w));
  const home=(h.ortg+a.drtg-c.baseline)*pace/100+c.hca+c.home_adj,away=(a.ortg+h.drtg-c.baseline)*pace/100+c.away_adj;
  const header=page.locator('#match-forecast-result');
  await expect(header.locator('[data-result="home"]')).toHaveText(home.toFixed(1));
  await expect(header.locator('[data-result="away"]')).toHaveText(away.toFixed(1));
  await expect(header.locator('[data-result="total"]')).toHaveText((home+away).toFixed(1));
  const sign=(v:number)=>(v>0?'+':'')+v.toFixed(1);
  await expect(header.locator('[data-result="margin"]')).toHaveText(sign(home-away));
  await expect(header.locator('[data-result="home-handicap"]')).toHaveText(sign(away-home));
  await expect(header.locator('[data-result="away-handicap"]')).toHaveText(sign(home-away));
 };
 await assertHeader();
 await expect(page.locator('.unified-top')).toContainText('Sacramento Kings');
 await expect(page.locator('.match-forecast')).not.toContainText('→');
 await expect(page.locator('#teams')).not.toContainText('PBP · AS-OF');
 await expect(page.locator('#teams')).not.toContainText('Season · Overall');
 await expect(page.locator('#teams .roster').first().getByRole('columnheader',{name:'ON ORtg / DRtg',exact:true})).toBeVisible();
 await expect(page.locator('#teams .roster').first().getByRole('columnheader',{name:'OFF ORtg / DRtg',exact:true})).toBeAttached();
 await expect(page.locator('#teams .roster').first().locator('tbody tr').filter({hasText:'Zach LaVine'}).locator('td').nth(1)).toHaveText('Стартер');
 await page.screenshot({path:`reports/roster-review-v2-${info.project.name}.png`,fullPage:false});
 await page.getByRole('button',{name:'Включить всех',exact:true}).click();await expect(page.locator('#impact-away')).toContainText('115.3');
 await expect(page.locator('#impact-away .impact-title')).toContainText('Все игроки разрешены');
 await assertHeader();
 await page.getByRole('switch',{name:'Memphis Grizzlies: Zach Edey',exact:true}).click();
 await expect(page.locator('#impact-away .rates')).toContainText('97.4');await assertHeader();
 await page.getByRole('switch',{name:'Sacramento Kings: Keegan Murray',exact:true}).click();
 await page.getByRole('switch',{name:'Sacramento Kings: Alex Karaban',exact:true}).click();
 await assertHeader();
 if(info.project.name==='chromium')await page.getByRole('button',{name:'Подстановка чисел',exact:true}).hover();else await page.getByRole('button',{name:'Подстановка чисел',exact:true}).click();
 await expect(page.getByRole('tooltip')).toContainText('Калибровка');
 await page.screenshot({path:`reports/match-header-v4-tooltip-${info.project.name}.png`,fullPage:false});
 await page.keyboard.press('Escape');await expect(page.getByRole('tooltip')).not.toBeVisible();
 await page.getByRole('button',{name:'M2',exact:true}).click();
 await page.getByRole('button',{name:'Линия БК',exact:true}).click();await page.locator('.market-m2-details summary').click();await expect(page.locator('#model-result .model-score')).toBeVisible();
 for(const [index,key] of ['home','away','total'].entries())await expect(page.locator(`#match-forecast-result [data-result="${key}"]`)).toHaveText(await page.locator('#model-result .model-score b').nth(index).innerText());
 await page.getByRole('button',{name:'Расчёт по составу',exact:true}).click();await assertHeader();
 await page.getByRole('button',{name:'Состав и сценарий',exact:true}).click();
 await page.screenshot({path:`reports/match-header-v4-${info.project.name}.png`,fullPage:false});
 await expect(page.locator('#roster-state-home')).toContainText('Ростер: Подтверждён');await expect(page.locator('#roster-state-away')).toContainText('Ростер: Подтверждён');
 await expect(page.locator('#roster-heading')).toContainText('изменён вручную');
 await page.getByRole('button',{name:'M4',exact:true}).click();
 await expect(page.locator('#match-forecast-result')).toContainText('полный перерасчёт M4 пока не подключён');
 await expect(page.locator('#match-forecast-result [data-result="home"]')).toHaveCount(0);
 await page.getByRole('button',{name:'Вернуть состав из БД',exact:true}).click();
 await expect(page.locator('#match-forecast-result [data-result="home"]')).toHaveText('115.9');
 await expect(page.locator('#match-forecast-result [data-result="away"]')).toHaveText('122.1');
 await expect(page.locator('#match-forecast-result [data-result="total"]')).toHaveText('238.0');
 await expect(page.locator('#match-forecast-result .market-tile.total .market-pick')).toContainText('OVER 235.5');
 await expect(page.locator('#match-forecast-result .market-tile.spread .market-pick')).toContainText('Memphis Grizzlies -3.5');
 await page.screenshot({path:`reports/match-header-v4-m4-${info.project.name}.png`,fullPage:false});
 await page.getByRole('button',{name:'Финальный счёт',exact:true}).click();
 await expect(page.locator('#match-forecast-result [data-result="home"]')).toHaveText('112');
 await expect(page.locator('#match-forecast-result [data-result="away"]')).toHaveText('123');
 await expect(page.locator('#match-forecast-result [data-result="total"]')).toHaveText('235');
 await expect(page.locator('#match-forecast-result [data-result="margin"]')).toHaveText('-11.0');
 await expect(page.locator('#match-forecast-result .market-pick')).toHaveCount(0); // Final scores cannot produce pregame picks.
 await page.screenshot({path:`reports/match-header-v4-final-${info.project.name}.png`,fullPage:false});
 await page.getByRole('button',{name:'Расчёт по составу',exact:true}).click();await assertHeader();
 const directions=await page.evaluate(()=>(window as any).eval(`(()=>{
  const q=(side,line,odds)=>({side,line,odds});return {
   over:totalDirection(101,[q('OVER',100,1.9),q('UNDER',100,1.9)]),
   under:totalDirection(99,[q('OVER',100,1.9),q('UNDER',100,1.9)]),
   push:totalDirection(100,[q('OVER',100,1.9),q('UNDER',100,1.9)]),
   missing:totalDirection(null,[q('OVER',100,1.9)]),
   noLine:totalDirection(100,[q('OVER',null,1.9)]),
   noOdds:totalDirection(101,[q('OVER',100,null)]),
   away:spreadDirection(-9.5,[q('HOME',3.5,1.9),q('AWAY',-3.5,1.9)]),
   home:spreadDirection(9.5,[q('HOME',-3.5,1.9),q('AWAY',3.5,1.9)]),
   spreadPush:spreadDirection(3.5,[q('HOME',-3.5,1.9),q('AWAY',3.5,1.9)])
  }})()`));
 expect(directions.over.side).toBe('OVER');expect(directions.over.edge).toBe(1);
 expect(directions.under.side).toBe('UNDER');expect(directions.under.edge).toBe(1);
 expect(directions.push.state).toBe('pass');expect(directions.spreadPush.state).toBe('pass');
 for(const key of ['missing','noLine','noOdds'])expect(directions[key].state).toBe('missing');
 expect(directions.away.teamSide).toBe('away');expect(directions.away.edge).toBe(6);
 expect(directions.home.teamSide).toBe('home');expect(directions.home.edge).toBe(6);
 const statuses=await page.evaluate(()=>(window as any).eval(`(()=>{const saved=structuredClone(ROSTER_SOURCE);
  ROSTER_SOURCE.home.lineup_type='expected';ROSTER_SOURCE.away.lineup_type='expected';const expected=rosterStatus('home');
  ROSTER_SOURCE.home.lineup_type='confirmed';ROSTER_SOURCE.away.lineup_type='confirmed';const confirmed=rosterStatus('away');
  ROSTER_SOURCE.home=null;const unknown=rosterStatus('home');Object.assign(ROSTER_SOURCE,saved);return {expected,confirmed,unknown}})()`));
 expect(statuses.expected.label).toBe('Не подтверждён');expect(statuses.confirmed.label).toBe('Подтверждён');expect(statuses.unknown.label).toBe('Не подтверждён');
 await page.getByRole('button',{name:'Линия БК',exact:true}).click();await expect(page.locator('#market-body')).toContainText('235.5');
 await page.getByRole('button',{name:'Отрезки',exact:true}).click();
 await expect(page.locator('#segment-filters .filter-row')).toHaveCount(4);
 await expect(page.getByRole('heading',{name:'Броски · забито / попытки',exact:true})).toBeVisible();
 await expect(page.locator('#segment-body')).not.toContainText('Ассисты');
 await expect(page.locator('#segment-table')).toContainText('AST');
 await page.screenshot({path:`reports/segments-review-v2-${info.project.name}.png`,fullPage:false});
 // Exercise every stored API slice; no stale team/window/venue/width is displayed.
 for(const team of ['Sacramento Kings','Memphis Grizzlies']){
  await page.getByRole('group',{name:'Команда',exact:true}).getByRole('button',{name:team,exact:true}).click();
  for(const window of ['Season','L5','L10']){
   await page.getByRole('group',{name:'Выборка',exact:true}).getByRole('button',{name:window,exact:true}).click();
   for(const venue of ['Overall','Home','Away']){
    await page.getByRole('group',{name:'Площадка',exact:true}).getByRole('button',{name:venue,exact:true}).click();
    for(const width of ['Четверть','5:00','3:20','2:00']){
     await page.getByRole('group',{name:'Размер отрезка',exact:true}).getByRole('button',{name:width,exact:true}).click();
     const expected=await page.evaluate(()=>{const d=(window as any).eval('segData()');return {count:d.rows.length,pf:d.rows[0].for.display.points.value,n:d.rows[0].for.display.points.games_used,opp:d.rows[0].against.display.points.games_used};});
     await expect(page.locator('.segment-table tbody tr')).toHaveCount(expected.count);
     await expect(page.locator('.segment-table tbody tr').first().locator('td').nth(2)).toHaveText(expected.pf==null?'—':expected.pf.toFixed(2));
     await expect(page.locator('.segment-table tbody tr').first().locator('td').nth(1)).toHaveText(`${expected.n}/${expected.opp}`);
    }
   }
  }
 }
 await page.getByRole('button',{name:'Q2',exact:true}).click();
 const names=await page.locator('.segment-table tbody tr td:first-child').allTextContents();expect(names.every(n=>n.startsWith('Q2'))).toBe(true);
 await page.locator('.segment-table tbody tr').last().locator('td').nth(2).click();await expect(page.locator('#selected-segment')).toContainText('Выбранный отрезок: Q2');
 await page.getByRole('button',{name:'Состав и сценарий',exact:true}).click();
 for(const toggle of await page.locator('#teams .team-panel').first().getByRole('switch').all())if(await toggle.getAttribute('aria-checked')==='true')await toggle.click();
 await expect(page.locator('#match-forecast-result')).toContainText('недостаточно полных данных');
 await expect(page.locator('#match-forecast-result [data-result="home"]')).toHaveCount(0);
 await expect(page.locator('#roster-state-home')).toContainText('Подтверждён');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});


test('review v5 integrates form, personal segments and league directories without changing roster forecasts',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[],http:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))http.push(r.url())});
 if(info.project.name==='chromium')await page.setViewportSize({width:1760,height:1100});
 await page.goto('file:///'+process.cwd().replaceAll('\\','/')+'/docs/per100/match-center-roster-review.html');
 const header=await page.locator('#match-forecast-result').innerText();
 await page.getByRole('button',{name:'Форма команд',exact:true}).click();
 const home=page.locator('#form-team-home'),away=page.locator('#form-team-away');
 const initialAway=await away.locator('.form-rates').innerText();
 for(const team of ['home','away'])for(const window of ['Season','L5','L10'])for(const venue of ['Overall','Home','Away']){
  const card=page.locator('#form-team-'+team);await card.locator('.form-filter').getByRole('button',{name:window,exact:true}).click();await card.locator('.form-filter').getByRole('button',{name:venue,exact:true}).click();
  const expected=await page.evaluate(({team,win,venue})=>(window as any).eval(`V5.profiles['${win}|${venue}']['${team}'].overview`),{team,win:window==='Season'?'season':window==='L5'?'last5':'last10',venue:venue==='Overall'?'all':venue.toLowerCase()});
  for(const [i,value] of [expected.pts,expected.opp_pts,typeof expected.pts==='number'&&typeof expected.opp_pts==='number'?expected.pts+expected.opp_pts:null].entries())await expect(card.locator('.form-rates b').nth(i)).toHaveText(typeof value==='number'?value.toFixed(1):'—');
  await expect(card.locator('.deviation')).toHaveCount(4);await expect(card.locator('.form-rates')).not.toContainText('ORtg');
  if(team==='home')expect(await away.locator('.form-rates').innerText()).toBe(initialAway);
 }
 await home.locator('.form-filter').getByRole('button',{name:'Season',exact:true}).click();await home.locator('.form-filter').getByRole('button',{name:'Overall',exact:true}).click();
 await home.getByRole('button',{name:'Четверти и половины',exact:true}).click();await expect(home.locator('.mean-table tbody tr')).toHaveCount(6);
 await expect(home.locator('.mean-table tbody tr td:first-child')).toHaveText(['Q1','Q2','H1','Q3','Q4','H2']);
 await expect(home.locator('.mean-table thead tr').last().locator('th')).toHaveText(['Avg','min','max','Avg','min','max','Avg','min','max']);
 const quarter=await page.evaluate(()=>(window as any).eval('V5.form.teams.home.history.map(g=>g.quarters["1"])'));
 await expect(home.locator('.mean-table tbody tr').first().locator('td').nth(1)).toHaveText((quarter.reduce((a:number,b:number)=>a+b,0)/quarter.length).toFixed(1));
 await page.locator('#form').screenshot({path:`reports/mockup-v6-form-${info.project.name}.png`});
 await away.locator('.form-filter').getByRole('button',{name:'Overall',exact:true}).click();
 await page.getByRole('button',{name:'Последние матчи',exact:true}).click();await expect(page.locator('#recent-home [data-history-game]')).toHaveCount(2);await expect(page.locator('#recent-away [data-history-game]')).toHaveCount(2);
 await page.locator('#recent-home').getByRole('button',{name:/Показать ещё/}).click();await expect(page.locator('#recent-home [data-history-game]')).toHaveCount(12);await expect(page.locator('#recent-away [data-history-game]')).toHaveCount(2);
 await expect(page.locator('#recent-home .season-divider')).toContainText(['Сезон 2027','Сезон 2026']);
 await expect(page.locator('#recent-home .history-table thead')).toContainText('Fouls');await expect(page.locator('#recent-away .history-table thead')).toContainText('Q4');
 await page.locator('#recent-home').getByRole('button',{name:'Home',exact:true}).click();await expect(page.locator('#recent-away [data-history-game]')).toHaveCount(2);await expect(page.locator('#recent-away button[data-value=all]')).toHaveClass('active');
 await page.getByRole('button',{name:'H2H',exact:true}).click();await expect(page.locator('#form [data-history-game]')).toHaveCount(10);
 expect(await page.locator('#form [data-history-game]').evaluateAll(rows=>rows.some(r=>r.getAttribute('data-history-game')?.endsWith(':0022600118')))).toBe(false);
 await expect(page.getByRole('group',{name:'Перспектива H2H',exact:true})).toHaveCount(0);
 await expect(page.locator('#form .history-table')).toContainText('Fouls');await expect(page.locator('#form')).toContainText('относительно Sacramento Kings');await expect(page.locator('[data-history-details]')).toHaveCount(0);
 await page.locator('#form').screenshot({path:`reports/mockup-v6-h2h-${info.project.name}.png`});
 await page.getByRole('button',{name:'Отрезки',exact:true}).click();await page.getByRole('group',{name:'Тип отрезков',exact:true}).getByRole('button',{name:'Игроки',exact:true}).click();
 for(const team of ['Sacramento Kings','Memphis Grizzlies'])for(const window of ['Season','L5','L10'])for(const venue of ['Overall','Home','Away'])for(const width of ['Четверть','5:00','6:00']){
  await page.getByRole('group',{name:'Команда игрока',exact:true}).getByRole('button',{name:team,exact:true}).click();
  await page.getByRole('group',{name:'Выборка игрока',exact:true}).getByRole('button',{name:window,exact:true}).click();
  await page.getByRole('group',{name:'Площадка игрока',exact:true}).getByRole('button',{name:venue,exact:true}).click();
  await page.getByRole('group',{name:'Размер отрезка игрока',exact:true}).getByRole('button',{name:width,exact:true}).click();
  const input=await page.evaluate(()=>(window as any).eval('({data:personalBlock(),state:personalState})'));
  if(!input.data.players.length){await expect(page.locator('#personal-body')).toContainText('нет сохранённых');continue}
  const player=input.data.players[0];await page.getByLabel('Игрок по отрезкам',{exact:true}).selectOption(player.player_id);
  await expect(page.locator('.personal-table tbody tr')).toHaveCount(player.rows.length);
  await expect(page.locator('.personal-table tbody tr').first().locator('td').nth(2)).toHaveText(player.rows[0][input.data.columns.indexOf('points')].toFixed(1));
 }
 await page.getByRole('group',{name:'Период игрока',exact:true}).getByRole('button',{name:'Q2',exact:true}).click();
 expect((await page.locator('.personal-table tbody tr td:first-child').allTextContents()).every(t=>t.startsWith('Q2'))).toBe(true);
 await page.locator('.personal-table tbody tr').last().click();const selected=await page.evaluate(()=>(window as any).eval('personalState.selected'));expect(selected.startsWith('Q2')).toBe(true);
 await page.locator('#segments').screenshot({path:`reports/mockup-v5-personal-${info.project.name}.png`});
 expect(await page.locator('#match-forecast-result').innerText()).toBe(header);
 for(const league of ['NBA','EuroLeague','ACB Liga','NBL']){
  const trigger=page.getByRole('button',{name:league+', меню лиги',exact:true});await trigger.click();await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByRole('menuitem')).toHaveText(['Матчи','Команды','Игроки']);await page.getByRole('menuitem',{name:'Команды',exact:true}).click();
  await expect(page.locator('.match-forecast')).not.toBeVisible();await expect(page.locator('#league-preview .directory-table tbody tr')).toHaveCount(2);
  await expect(page.locator('#league-preview .directory-table')).toContainText(league==='NBA'?'Pace48':'Pace40');
  await page.locator('#league-preview .directory-table tbody tr').first().getByRole('button').click();await expect(page.locator('#directory-detail')).toContainText('Профиль до матча');
  await page.getByRole('group',{name:'Раздел лиги',exact:true}).getByRole('button',{name:'Игроки',exact:true}).click();await expect(page.locator('#directory-table tbody tr').first()).not.toContainText('Игрок не найден');
  await page.locator('#directory-table tbody tr').first().getByRole('button').click();await expect(page.locator('#directory-detail')).toContainText('ORtg');
 }
 await page.getByRole('button',{name:'NBA, меню лиги',exact:true}).click();await page.getByRole('menuitem',{name:'Игроки',exact:true}).click();
 await page.getByLabel('Поиск игрока',{exact:true}).fill('Zach LaVine');await expect(page.locator('#directory-table tbody tr')).toHaveCount(1);
 await page.locator('#directory-table').getByRole('button',{name:'Zach LaVine',exact:true}).click();await page.getByRole('button',{name:'Личные отрезки игрока →',exact:true}).click();
 await expect(page.getByLabel('Игрок по отрезкам',{exact:true})).toHaveValue('203897');await expect(page.locator('#personal-body h3').first()).toHaveText('Zach LaVine');
 await page.getByRole('button',{name:'NBA, меню лиги',exact:true}).click();await page.getByRole('menuitem',{name:'Матчи',exact:true}).click();
 await page.getByLabel('Дата календаря лиги',{exact:true}).fill('2026-10-26');await expect(page.locator('[data-preview-game="nba:2027:0022600118"]')).toBeVisible();
 await page.locator('[data-preview-game="nba:2027:0022600118"]').getByRole('button',{name:'Открыть согласованную карточку →',exact:true}).click();
 expect(await page.locator('#match-forecast-result').innerText()).toBe(header);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);expect(http).toEqual([]);
});


test('review v7 separates roster states, market groups and matching segment controls',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 if(info.project.name==='chromium')await page.setViewportSize({width:1760,height:1100});
 await page.goto('file:///'+process.cwd().replaceAll('\\','/')+'/docs/per100/match-center-roster-review.html');
 await expect(page.locator('.market-line-edge').first()).toContainText('Линия БК: 115.5');await expect(page.locator('.market-line-edge').first()).toContainText('Запас 7.4 очк.');
 expect(await page.locator('.market-line-edge').evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth))).toBe(true);
 const activeColor=async(selector:string)=>page.locator(selector).evaluate(el=>getComputedStyle(el).backgroundColor);
 expect(await activeColor('nav.tabs button.active')).not.toBe(await activeColor('.mode-bar button.active'));
 const savedStatus=await page.evaluate(()=>(window as any).eval(`(()=>{const saved=ROSTER_SOURCE.home.lineup_type;ROSTER_SOURCE.home.lineup_type='expected';renderRosterStatus();return saved})()`));
 await expect(page.locator('#roster-state-home')).toContainText('Не подтверждён');await expect(page.locator('#roster-state-away')).toContainText('Подтверждён');
 const colors=await page.locator('.roster-state').evaluateAll(els=>els.map(el=>({bg:getComputedStyle(el).backgroundColor,text:getComputedStyle(el).color})));
 expect(colors[0].bg).not.toBe(colors[1].bg);expect(colors.every(c=>c.text==='rgb(255, 255, 255)')).toBe(true);
 await page.evaluate(saved=>(window as any).eval(`ROSTER_SOURCE.home.lineup_type=${JSON.stringify(saved)};renderRosterStatus()`),savedStatus);
 await page.screenshot({path:`reports/mockup-v6-roster-${info.project.name}.png`,fullPage:false});
 await page.getByRole('button',{name:'Форма команд',exact:true}).click();await expect(page.locator('.fair-handicap')).toHaveCount(0);await expect(page.getByRole('button',{name:'Margin · разница очков',exact:true})).toHaveCount(2);
 await page.getByRole('button',{name:'Линия БК',exact:true}).click();
 const actual:number[]=[];
 for(const key of ['main','periods','props','players']){await page.locator(`[data-market-tab=${key}]`).click();actual.push(...await page.locator('[data-quote-index]').evaluateAll(els=>els.map(e=>Number(e.getAttribute('data-quote-index')))));}
 actual.sort((a,b)=>a-b);
 const expected=await page.evaluate(()=>(window as any).eval(`MARKETS.data.rows.map((q,i)=>({q,i})).filter(({q})=>Number.isFinite(q.odds)&&q.odds>1&&!q.market.endsWith('_handicap_raw')).map(({i})=>i)`));
 expect(actual).toEqual(expected);expect(new Set(actual).size).toBe(actual.length);expect(actual.length).toBe(54);
 await expect(page.locator('#market-body')).toContainText('котировки на показатели игроков не сохранены');
 await expect(page.locator('#market-body .quote-table')).toHaveCount(0);
 await page.locator('[data-market-tab=main]').click();
 await expect(page.locator('nav.tabs [data-tab=models]')).toHaveCount(0);
 const total=page.locator('[data-market=total][data-period=FT]');
 await expect(total.locator('td').nth(4)).toContainText('227.6');await expect(total.locator('td').nth(5)).toContainText('229.2');await expect(total.locator('td').nth(6)).toContainText('238.0');
 await page.locator('[data-market-tab=props]').click();
 await expect(page.locator('[data-market="2-Points_total"] td').last()).toContainText('57.9');
 await expect(page.locator('[data-market="3-Points_total"] td').last()).toContainText('25.9');
 await expect(page.locator('[data-market="Rebounds_total"] td').last()).toHaveText('—');
 await expect(page.locator('[data-market$="handicap_raw"]')).toHaveCount(0);await expect(page.locator('#market-body')).not.toContainText('M1 / M2 / M4 — сохранённый расчёт');
 expect((await page.locator('.quote-coverage').allTextContents()).filter(t=>t.includes('/')).every(t=>!/\/[3-9]\b/.test(t))).toBe(true); // This NBA regular-season sample has only 2 games; never use the saved mixed 7-game shooting ladder.
 await page.getByRole('group',{name:'Покрытие рынков',exact:true}).getByRole('button',{name:'L5',exact:true}).click();await expect(page.locator('[data-quote-index]')).toHaveCount(24);
 await page.screenshot({path:`reports/mockup-v6-markets-${info.project.name}.png`,fullPage:false});
 await page.getByRole('button',{name:'Отрезки',exact:true}).click();await expect(page.locator('#segment-window')).toHaveCount(0);await expect(page.locator('#segment-intervals')).toHaveCount(0);
 await expect(page.locator('#segments > .row > h2')).toHaveCount(0);await expect(page.locator('#segment-score')).toHaveCount(0);
 await expect(page.locator('#segment-filters .filter-row')).toHaveCount(4);
 const rows=page.locator('.segment-table tbody tr');await rows.last().locator('td').nth(2).click();
 const state=await page.evaluate(()=>(window as any).eval(`({name:selectedSegment,pf:visibleSegments().find(r=>r.name===selectedSegment).for.display.points.value})`));
 await expect(page.locator('.segment-table tr.selected button')).toHaveAttribute('data-segment',state.name);
 await expect(page.locator('#segment-body .metric-group').first().locator('tbody tr').first().locator('td').nth(1)).toHaveText(state.pf==null?'—':state.pf.toFixed(1));
 await expect(page.locator('#segment-body .compare-bars')).toHaveCount(10);
 expect(await page.locator('#segment-body .compare-bars i').first().evaluate(el=>getComputedStyle(el).height)).toBe('10px');
 expect(await activeColor('#segment-filters button.active >> nth=0')).not.toBe(await activeColor('.mode-bar button.active'));
 await page.screenshot({path:`reports/mockup-v7-segments-${info.project.name}.png`,fullPage:false});
 await page.getByRole('group',{name:'Тип отрезков',exact:true}).getByRole('button',{name:'Игроки',exact:true}).click();
 await expect(page.locator('#personal-controls .filter-row')).toHaveCount(4);await expect(page.locator('#personal-interval')).toHaveCount(0);
 await expect(page.locator('.personal-player-row #personal-player')).toBeVisible();await expect(page.locator('.personal-player-row h3')).toHaveText('Zach LaVine');await expect(page.locator('.personal-player-team')).toHaveText('Sacramento Kings');await expect(page.locator('#personal-body')).not.toContainText('· личная статистика');await expect(page.locator('#personal-body .selected-segment')).toContainText('Выбранный отрезок:');
 await expect(page.locator('#personal-body .compare-bars')).toHaveCount(8);await expect(page.locator('#personal-body')).toContainText('Эффективность');
 await expect(page.locator('[data-segment-view=team] svg')).toBeAttached();await expect(page.locator('[data-segment-view=personal] svg')).toBeVisible();
 expect(await activeColor('[data-segment-view=personal]')).not.toBe(await activeColor('#personal-controls button.active >> nth=0'));
 await page.screenshot({path:`reports/mockup-v7-personal-${info.project.name}.png`,fullPage:false});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
});


test('local integrated review uses live API data and the v10 roster workflow',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[],failures:string[]=[],payloads=new Map<string,any>();
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')){if(r.status()>=400)failures.push(r.status()+' '+r.url());if(r.ok())void r.json().then(d=>payloads.set(new URL(r.url()).pathname+new URL(r.url()).search,d)).catch(()=>{})}});
 if(info.project.name==='chromium')await page.setViewportSize({width:1760,height:1100});
 await page.goto('/games/nba/2027/0022600118?lang=ru');await expect(page.getByRole('switch',{name:'Memphis Grizzlies: Zach Edey',exact:true})).toBeVisible({timeout:60000});
 const header=page.locator('.match-forecast'),before=await header.locator('[data-result=away]').innerText();
 const source=payloads.get('/api/backend/api/v2/games/nba/2027/0022600118/players?window=season&side=all');expect(source.identity.game_id).toBe('0022600118');
 const state=source.data.teams.away,stints=state.lineup_history.stints.filter((r:any)=>!r.players.some((id:string)=>state.players.some((p:any)=>p.player_id===id&&/\bOUT\b/i.test([p.match_roster?.availability,p.match_roster?.injury_status,p.injury_status].join(' ')))));
 const sum=(k:string)=>stints.reduce((v:number,r:any)=>v+r[k],0);await expect(page.locator('.team-panel').nth(1).locator('.rates b').first()).toHaveText((100*sum('points_for')/sum('off_possessions')).toFixed(1));
 await page.getByRole('switch',{name:'Memphis Grizzlies: Zach Edey',exact:true}).click();expect(await header.locator('[data-result=away]').innerText()).not.toBe(before);
 await page.getByRole('group',{name:'Расчёт матча',exact:true}).getByRole('button',{name:'M4',exact:true}).click();await expect(header).toContainText('Верните состав из БД');
 await page.getByRole('button',{name:'Состав из БД',exact:true}).click();await expect(header.locator('[data-result=home]')).toHaveText('115.9');
 await page.getByRole('group',{name:'Расчёт матча',exact:true}).getByRole('button',{name:'Финальный счёт',exact:true}).click();await expect(header.locator('[data-result=home]')).toHaveText('112');await expect(header.locator('.market-pick')).toHaveCount(0);
 await page.getByRole('group',{name:'Расчёт матча',exact:true}).getByRole('button',{name:'Расчёт по составу',exact:true}).click();
 await page.screenshot({path:`reports/integrated-v10-roster-${info.project.name}.png`,fullPage:false});
 await page.getByRole('tab',{name:'Линия БК',exact:true}).click();await expect(page.locator('.quote-table').first()).toContainText('235.5');
 for(const label of ['Основная линия','Половина / четверть','Показатели команды','Показатели игроков']){await page.getByRole('group',{name:'Раздел линии',exact:true}).getByRole('button',{name:label,exact:true}).click();await expect(page.locator('[data-market$="handicap_raw"]')).toHaveCount(0)}
 await page.getByRole('tab',{name:'Форма команд',exact:true}).click();await expect(page.getByTestId('team-form-home')).toContainText('PF');await expect(page.locator('.fair-handicap')).toHaveCount(0);
 await page.getByTestId('team-form-home').getByRole('button',{name:'Четверти и половины',exact:true}).click();await expect(page.locator('.period-means tbody tr')).toHaveCount(6);
 await page.getByRole('button',{name:'Последние матчи',exact:true}).click();await expect(page.locator('.recent-team')).toHaveCount(2);await expect(page.locator('.recent-team').first().locator('[data-history-game]')).toHaveCount(2);
 await page.locator('.recent-team').first().getByRole('button',{name:'Показать ещё 10 игр',exact:true}).click();await expect(page.locator('.recent-team').first().locator('[data-history-game]')).toHaveCount(12);await expect(page.locator('.recent-team').last().locator('[data-history-game]')).toHaveCount(2);
 await page.getByRole('button',{name:'H2H',exact:true}).click();await expect(page.locator('.history-table tbody [data-history-game]')).toHaveCount(10);expect((await page.locator('[data-history-game]').evaluateAll(rows=>rows.map(r=>r.getAttribute('data-history-game')))).some(x=>x?.endsWith(':0022600118'))).toBe(false);
 await page.getByRole('tab',{name:'Отрезки',exact:true}).click();await expect(page.getByTestId('review-segment-filters')).toBeVisible();await page.getByRole('group',{name:'Тип отрезков',exact:true}).getByRole('button',{name:'Игроки',exact:true}).click();await expect(page.getByLabel('Игрок по отрезкам',{exact:true})).toBeVisible({timeout:60000});await expect(page.locator('.personal-table')).toContainText('2PM / 2PA');
 await page.getByRole('group',{name:'Выборка отрезков',exact:true}).getByRole('button',{name:'L5',exact:true}).click();await expect(page.getByLabel('Игрок по отрезкам',{exact:true})).toBeVisible();
 await page.getByRole('group',{name:'Размер отрезка',exact:true}).getByRole('button',{name:'5:00',exact:true}).click();await expect(page.locator('.personal-table tbody tr')).toHaveCount(12);
 await page.screenshot({path:`reports/integrated-v10-personal-${info.project.name}.png`,fullPage:false});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);expect(failures).toEqual([]);
});

test('local review supports ACB NBL and preserves EuroLeague Flow canaries',async({page},info)=>{
 test.setTimeout(240000);const errors:string[]=[],failures:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=400)failures.push(r.status()+' '+r.url())});
 if(info.project.name==='chromium')await page.setViewportSize({width:1760,height:1100});
 for(const [league,id] of [['acb-liga','105405'],['nbl','330000034'],['euroleague','52'],['euroleague','45'],['euroleague','9']]){
  const playerResponse=page.waitForResponse(r=>r.url().includes(`/games/${league}/2027/${id}/players?window=season&side=all`),{timeout:60000});
  await page.goto(`/games/${league}/2027/${id}?lang=ru`);await expect(page.getByTestId('match-review')).toBeVisible({timeout:60000});const response=await playerResponse;expect(response.status()).toBe(200);const players=await response.json();
  if(Object.values(players.data.teams).some((team:any)=>team.players.some((p:any)=>p.gp>0)))await expect(page.locator('.roster tbody tr').first()).toBeVisible();else await expect(page.locator('.roster tbody tr')).toHaveCount(0);
  if(league==='euroleague'){await page.getByRole('tab',{name:'Game Flow',exact:true}).click();await expect(page.getByRole('heading',{name:'Game Flow',exact:true})).toBeVisible();await expect(page.locator('.per100-flow-chart')).toBeVisible({timeout:60000});}
  else{await page.getByRole('tab',{name:'Отрезки',exact:true}).click();await expect(page.locator('.segment-table')).toBeVisible({timeout:60000});await expect(page.locator('.segment-summary .metric-group')).toHaveCount(4);await page.screenshot({path:`reports/integrated-v10-${league}-${info.project.name}.png`,fullPage:false});}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});


test('integrated review keeps final player boxscores separate from pregame appearances',async({page})=>{
 test.setTimeout(90000);
 const summaryResponse=page.waitForResponse(r=>r.url().includes('/games/euroleague/2027/9/summary'));
 const playerResponse=page.waitForResponse(r=>r.url().includes('/games/euroleague/2027/9/players?window=season&side=all'));
 await page.goto('/games/euroleague/2027/9?lang=ru');const summary=await (await summaryResponse).json(),players=await (await playerResponse).json();
 await page.getByRole('tab',{name:'Игроки подробно',exact:true}).click();
 await page.getByRole('group',{name:'Статистика игроков',exact:true}).getByRole('button',{name:'Итоговая статистика',exact:true}).click();
 await expect(page.locator('.full-table tbody tr')).toHaveCount(Object.values(players.data.teams).reduce((n:number,t:any)=>n+t.game_players.length,0));
 await page.getByRole('group',{name:'Расчёт матча',exact:true}).getByRole('button',{name:'Финальный счёт',exact:true}).click();
 await expect(page.locator('[data-result=home]')).toHaveText(String(summary.game.home_score));await expect(page.locator('.market-pick')).toHaveCount(0);
});


test('release branding directories final quarters and segment explanations use real API data',async({page},info)=>{
 test.setTimeout(240000);const errors:string[]=[],failures:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=400)failures.push(r.status()+' '+r.url())});
 if(info.project.name==='chromium')await page.setViewportSize({width:1760,height:1100});
 const summaryWait=page.waitForResponse(r=>r.url().includes('/games/nba/2027/0022600118/summary'));
 await page.goto('/games/nba/2027/0022600118?lang=ru');const summary=await (await summaryWait).json();
 await expect(page.locator('.logo img')).toHaveAttribute('src','/icons/per100-logo.webp');
 await expect(page.locator('.roster tbody tr').first()).toBeVisible({timeout:60000});
 await page.getByRole('group',{name:'Расчёт матча',exact:true}).getByRole('button',{name:'Финальный счёт',exact:true}).click();
 await expect(page.locator('[data-result=total]')).toHaveText(String(summary.game.home_score+summary.game.away_score));
 await expect(page.locator('.final-quarters')).toContainText(summary.game.team_home_q['1']+':'+summary.game.team_away_q['1']);
 await expect(page.locator('.market-tiles')).not.toContainText('Actual');await expect(page.locator('.market-tiles')).not.toContainText('Факт');
 await page.screenshot({path:`reports/branding-final-${info.project.name}.png`,fullPage:false});
 await page.getByRole('tab',{name:'Отрезки',exact:true}).click();await expect(page.locator('.segment-table tbody tr').first()).toBeVisible({timeout:60000});
 const headings=page.locator('.segment-table th');await expect(headings).toContainText(['Segment','N Team/Opp','PF / G','PA / G','Total','PPP','2PM / 2PA','2PT%','3PM / 3PA','3PT%','Sec/Poss','TOV','OREB','DREB','Fouls']);
 expect(await headings.evaluateAll(nodes=>nodes.every(n=>n.querySelector('button[title]')?.getAttribute('title')))).toBe(true);
 const row=page.locator('.segment-table tbody tr').first();const pf=Number(await row.locator('td').nth(2).innerText()),pa=Number(await row.locator('td').nth(3).innerText());expect(Number(await row.locator('td').nth(4).innerText())).toBeCloseTo(pf+pa,1);
 const teamChoice=page.getByRole('group',{name:'Команда отрезков',exact:true}).getByRole('button',{pressed:true});expect(await teamChoice.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(await page.locator('nav.tabs button.active').evaluate(el=>getComputedStyle(el).backgroundColor));
 await page.screenshot({path:`reports/branding-segments-${info.project.name}.png`,fullPage:false});
 await page.getByRole('group',{name:'Тип отрезков',exact:true}).getByRole('button',{name:'Игроки',exact:true}).click();await expect(page.locator('.personal-table tbody tr').first()).toBeVisible({timeout:60000});
 expect(await page.locator('.personal-table tbody tr').first().locator('td').nth(1).innerText()).toMatch(/^(?:\d+\.\d{2}|—) \/ (?:\d+\.\d{2}|—)$/);
 await page.getByRole('tab',{name:'Данные и методика',exact:true}).click();await expect(page.locator('.match-guide article')).toHaveCount(8);await expect(page.locator('.match-guide')).toContainText('7.53');
 for(const slug of ['nba','acb-liga','euroleague','nbl']){
  const responseWait=page.waitForResponse(r=>r.url().includes(`/leagues/${slug}/2027/directory?kind=teams`));
  await page.goto(`/leagues/${slug}?view=teams&season=2027&lang=ru`);const response=await responseWait;expect(response.status()).toBe(200);const teams=await response.json();
  await expect(page.locator('.directory table tbody tr')).toHaveCount(teams.teams.length);expect(teams.teams.length).toBeGreaterThan(0);
  const team=teams.teams.find((t:any)=>t.games>0);const playersWait=page.waitForResponse(r=>r.url().includes(`/leagues/${slug}/2027/directory?kind=players`));
  await page.goto(`/leagues/${slug}?view=players&season=2027&team=${encodeURIComponent(team.team_name)}&lang=ru`);const players=await (await playersWait).json();
  await expect(page.locator('.directory table tbody tr')).toHaveCount(players.players.length);expect(players.players.every((p:any)=>p.gp>0)).toBe(true);expect(players.players.length).toBeGreaterThan(0);
  await page.locator('.directory table tbody tr').first().getByRole('link').first().click();await expect(page.locator('.generic-player')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.screenshot({path:`reports/branding-directory-${info.project.name}.png`,fullPage:false});
 await page.locator('.nav').getByRole('button',{name:/NBA/}).click();await expect(page.locator('.league-dropdown')).toBeVisible();await expect(page.locator('.league-dropdown a')).toHaveText(['Расписание','Команды','Игроки']);await page.keyboard.press('Escape');await expect(page.locator('.league-dropdown')).toHaveCount(0);
 expect(await page.locator('img.team-logo').evaluateAll(nodes=>nodes.every((n:any)=>n.complete&&n.naturalWidth>0))).toBe(true);expect(errors).toEqual([]);expect(failures).toEqual([]);
});


test('rosters fit their panels and segment team choice matches the green match tabs',async({page},info)=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 for(const width of (info.project.name==='mobile'?[360,393]:[1280,1440,1760])){
  await page.setViewportSize({width,height:1050});await page.goto('/games/nba/2027/0022600118?lang=en');
  await expect(page.locator('.roster tbody tr').first()).toBeVisible({timeout:60000});
  const fits=await page.locator('.roster').evaluateAll(tables=>tables.map(table=>({table:table.scrollWidth,width:table.clientWidth,wrap:table.parentElement!.scrollWidth,available:table.parentElement!.clientWidth,ratings:[...table.querySelectorAll('td:nth-child(7),td:nth-child(8)')].every(cell=>cell.scrollWidth<=cell.clientWidth+1)})));
  expect(fits.every(t=>t.table<=t.width+1&&t.wrap<=t.available+1&&t.ratings)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.locator('.roster').first().screenshot({path:`reports/compact-rosters-${info.project.name}.png`});
 await page.getByRole('tab',{name:'Segments',exact:true}).click();
 const selected=page.getByRole('group',{name:'Segment team',exact:true}).getByRole('button',{pressed:true});
 expect(await selected.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(await page.locator('nav.tabs button.active').evaluate(el=>getComputedStyle(el).backgroundColor));
 await page.getByRole('group',{name:'Segment type',exact:true}).getByRole('button',{name:'Players',exact:true}).click();
 expect(await selected.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(await page.locator('nav.tabs button.active').evaluate(el=>getComputedStyle(el).backgroundColor));
 expect(errors).toEqual([]);
});


for(const [league,name] of [['nba','Memphis Grizzlies'],['acb-liga','Girona'],['euroleague','Valencia'],['nbl','Sydney Kings']])test(`league profiles include the latest finished game: ${league}`,async({page},info)=>{
 test.setTimeout(240000);const errors:string[]=[],failures:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=400)failures.push(r.status()+' '+r.url())});
 if(info.project.name==='chromium')await page.setViewportSize({width:1760,height:1100});
  const d=await (await page.request.get(`/api/backend/api/v2/leagues/${league}/2027/directory?kind=teams&team=${encodeURIComponent(name)}`)).json(),team=d.teams[0];expect(team.asof_game_id).toBeTruthy();
  const base=`/teams/${league}/2027/${encodeURIComponent(name)}/through/${team.asof_game_id}`;const formResponse=page.waitForResponse(r=>r.url().includes(base+'/team-form'));
  await page.goto(`/leagues/${league}?view=teams&season=2027&team=${encodeURIComponent(name)}&lang=en`);
  const form=await (await formResponse).json();await expect(page.getByTestId('directory-profile')).toHaveAttribute('data-asof-game',team.asof_game_id);
  await expect(page.getByRole('tab',{name:'Team Form',exact:true})).toHaveAttribute('aria-selected','true');await expect(page.locator('[data-testid^=team-form-]')).toHaveCount(1);
  expect(form.as_of.history_operator).toBe('<=');expect(form.data.teams[team.asof_team_side].history.some((g:any)=>g.game_id===team.asof_game_id)).toBe(true);const match=await(await page.request.get(`/api/backend/api/v2/games/${league}/2027/${team.asof_game_id}/team-form`)).json();expect(match.as_of.history_operator).toBe('<');expect(match.data.teams[team.asof_team_side].history.every((g:any)=>g.game_id!==team.asof_game_id)).toBe(true);await expect(page.locator('.directory-catalog')).toHaveCount(0);
  const responseWait=page.waitForResponse(r=>r.url().includes(base+'/segments?'));
  await page.getByRole('tab',{name:'Segments',exact:true}).click();const segments=await (await responseWait).json();expect(segments.data.team_side).toBe(team.asof_team_side);
  if(segments.available)await expect(page.locator('.segment-table')).toBeVisible();
  await expect(page.getByRole('group',{name:'Segment team',exact:true}).getByRole('button')).toHaveCount(1);await expect(page.getByRole('group',{name:'Segment team',exact:true})).toContainText(name);
  await page.getByRole('tab',{name:'Player details',exact:true}).click();await expect(page.locator('.recent-team')).toHaveCount(1,{timeout:60000});await expect(page.locator('.recent-team h3')).toHaveText(name);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);expect(failures).toEqual([]);
});

test('directory player sample switches without showing a team catalog',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[],failures:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/api/backend/api/v2/')&&r.status()>=400)failures.push(r.status()+' '+r.url())});
 await page.goto('/leagues/nba?view=teams&season=2027&lang=en');await expect(page.locator('.directory-catalog tbody tr').first()).toBeVisible();
 for(const k of ['2PM/A','3PM/A','TOV'])await expect(page.locator('.directory-catalog').getByRole('columnheader',{name:k,exact:true})).toBeVisible();
 const sizes=await page.locator('.directory-catalog tbody tr').first().evaluate(row=>({name:parseFloat(getComputedStyle(row.querySelector('.directory-name')!).fontSize),metric:parseFloat(getComputedStyle(row.children[1]).fontSize)}));expect(sizes.name).toBeGreaterThan(sizes.metric);
 await page.goto('/leagues/nba?view=players&season=2027&team=Memphis+Grizzlies&player=1629660&lang=en');
 await expect(page.locator('.directory-detail h2')).toContainText('Ty Jerome');await expect(page.locator('.directory-catalog')).toHaveCount(0);
 const select=page.getByLabel('Segment player',{exact:true});await expect(select).toHaveValue('1629660',{timeout:60000});await expect(page.locator('.personal-table')).toBeVisible();await expect(page.locator('.directory-cta')).toBeVisible();
 await page.getByRole('group',{name:'Segment sample',exact:true}).getByRole('button',{name:'L5',exact:true}).click();await expect(page.locator('.personal-table')).toBeVisible();
 const options=await select.locator('option').evaluateAll(nodes=>nodes.map((n:any)=>({id:n.value,name:n.textContent.split(' · ')[0]})));const other=options.find((p:any)=>p.id!=='1629660')!;await select.selectOption(other.id);
 await expect(page).toHaveURL(new RegExp('player='+other.id));await expect(page.locator('.directory-detail h2')).toContainText(other.name);await expect(page.getByRole('group',{name:'Segment sample',exact:true}).getByRole('button',{name:'L5',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.screenshot({path:`reports/directory-profiles-${info.project.name}.png`,fullPage:false});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);expect(failures).toEqual([]);
});


test('schedule keeps card typography with three equal desktop columns and a visible game link',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/schedule?lang=en');await selectScheduleDate(page,'2026-10-16');await page.locator('.pillbar').getByRole('button',{name:'All',exact:true}).click();await expect(page.locator('.schedule .game').first()).toBeVisible();
 for(const [width,columns] of [[1760,3],[1440,3],[1100,2],[393,1]]){
  await page.setViewportSize({width,height:1000});
  const grid=await page.locator('.schedule').evaluate(el=>({cols:getComputedStyle(el).gridTemplateColumns.split(' ').length,width:el.clientWidth,cards:[...el.children].map(c=>c.getBoundingClientRect().width)}));
  expect(grid.cols).toBe(columns);expect(Math.max(...grid.cards)-Math.min(...grid.cards)).toBeLessThan(2);expect(grid.width).toBeGreaterThan(width-70);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 const link=page.locator('a.game').first();await expect(link.locator('.game-open')).toHaveText('Game card →');expect(await link.locator('.game-open').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(182, 243, 94)');
 await page.screenshot({path:`reports/schedule-wide-${info.project.name}.png`,fullPage:false});
 await link.click();await expect(page).toHaveURL(/\/games\//);expect(errors).toEqual([]);
});
