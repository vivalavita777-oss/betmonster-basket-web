import {test,expect} from '@playwright/test';
import fs from 'node:fs';
test.setTimeout(120000);
const screenshots=process.env.PER100_SCREENSHOT_DIR || 'docs/per100/screenshots';
test.beforeAll(()=>fs.mkdirSync(screenshots,{recursive:true}));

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

test('2026 explicitly lacks Game Flow and seasons keep identity',async({page},info)=>{
 await page.goto('/schedule?lang=ru');await page.getByLabel('Season',{exact:true}).selectOption('2026');
 await expect(page.locator('.alert[role="status"]')).toContainText('Game Flow V2 не опубликован');
 await expect(page.locator('a.game').first()).toBeVisible({timeout:60000});
 expect(await page.locator('a.game').first().getAttribute('href')).toContain('/2026/');
 await page.screenshot({path:`${screenshots}/schedule2026-${info.project.name}.png`,fullPage:true});
});

test('scheduled games filter across pages and team AS-OF loads',async({page},info)=>{
 await page.goto('/schedule?lang=ru');
 await page.getByRole('button',{name:'Предстоящие',exact:true}).click();
 await expect(page.locator('a.game').first()).toContainText('#55');
 await page.screenshot({path:`${screenshots}/schedule-scheduled-${info.project.name}.png`,fullPage:true});
 await page.screenshot({path:`${screenshots}/schedule-scheduled-viewport-${info.project.name}.png`});
 expect(await page.getByLabel('UTC date').locator('option').count()).toBeGreaterThan(1);
 await page.goto('/teams/euroleague/2027/Hapoel%20Tel%20Aviv?game_id=48&lang=ru');
 await expect(page.getByRole('heading',{name:'Hapoel Tel Aviv',exact:true})).toBeVisible();
 await expect(page.getByText('Профиль недоступен')).toHaveCount(0);
 await expect(page.getByText(/AS-OF:/)).toBeVisible({timeout:30000});
 await expect(page.getByText(/Source games|Игры источника/)).toContainText('3, 12, 22, 34');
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
