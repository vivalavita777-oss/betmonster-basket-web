import {test,expect} from '@playwright/test';
import fs from 'node:fs';
import crypto from 'node:crypto';
test.setTimeout(180000);
test('preview has glossary, two layouts, tables, charts and preserves roster tab',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/games/euroleague/2027/74?lang=ru');
 await expect(page.getByTestId('match-preview')).toContainText('Бавария — Барселона',{timeout:90000});
 await expect(page.getByRole('tab',{name:'Разбор матча',exact:true})).toHaveAttribute('aria-selected','true');
 await page.getByText('Короткий словарь: как читать разбор').click();
 await expect(page.getByText('Тотал больше / меньше: сумма очков выше / ниже выбранной линии.')).toBeVisible();
 await page.getByRole('button',{name:'Подробно',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Как меняется атака внутри первой половины'})).toBeVisible();
 expect(await page.locator('.preview-chart').count()).toBe(5);
 await expect(page.getByRole('group',{name:'Расчёт матча'})).toBeVisible();
 await expect(page.getByText('Расчёт в разборе',{exact:true})).toBeVisible();
 expect(await page.locator('.preview-warning').count()).toBe(0);
 const widths=await page.evaluate(()=>({preview:document.querySelector('.match-preview')!.getBoundingClientRect().width,review:document.querySelector('.mc-review')!.getBoundingClientRect().width}));
 expect(Math.abs(widths.preview-widths.review)).toBeLessThan(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
 fs.mkdirSync('reports/preview-account',{recursive:true});
 await page.screenshot({path:`reports/preview-account/preview-full-${info.project.name}.png`,fullPage:true});
 await page.getByRole('button',{name:'Кратко',exact:true}).click();
 await page.screenshot({path:`reports/preview-account/preview-brief-${info.project.name}.png`,fullPage:true});
 await page.getByRole('tab',{name:'Состав и сценарий',exact:true}).click();
 await expect(page.locator('.team-panel').first()).toContainText('Kamar Baldwin',{timeout:120000});
 expect(errors).toEqual([]);
});
test('email registration, persistent session, nickname and logout',async({page},info)=>{
 const email='codex-ui-'+crypto.randomUUID()+'@example.invalid';const password=crypto.randomBytes(20).toString('hex');
 await page.goto('/account');
 await page.getByRole('button',{name:'Создать аккаунт',exact:true}).click();
 await page.getByLabel('Имя / ник',{exact:true}).fill('Проверка '+info.project.name);
 await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Пароль',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Зарегистрироваться',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Ваш аккаунт',exact:true})).toBeVisible({timeout:60000});
 await expect(page.getByText('Пробный доступ активен',{exact:true})).toBeVisible();
 await page.getByLabel('Имя / ник',{exact:true}).fill('Баскетбол');
 await page.getByRole('button',{name:'Сохранить имя',exact:true}).click();await expect(page.getByRole('heading',{name:'Баскетбол',exact:true})).toBeVisible();
 await page.reload();await expect(page.getByRole('heading',{name:'Баскетбол',exact:true})).toBeVisible();
 const me=await page.request.get('/api/backend/api/v2/account/me');const user=await me.json();
 fs.appendFileSync('reports/preview-account/test-accounts.jsonl',JSON.stringify({id:user.id,email})+'\n');
 await page.screenshot({path:`reports/preview-account/account-${info.project.name}.png`,fullPage:true});
 await page.getByRole('button',{name:'Выйти',exact:true}).click();await expect(page.getByRole('heading',{name:'Добро пожаловать',exact:true})).toBeVisible();
 expect((await page.request.get('/api/backend/api/v2/account/me')).status()).toBe(401);
});


test('universal preview header keeps NBA ACB NBL EuroLeague forecasts and odds visible',async({page},info)=>{
 test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const results=[];
 for(const [league,id] of [['nba','0022600131'],['euroleague','74'],['acb-liga','105405'],['nbl','330000034']]){
  const base='/api/v2/games/'+league+'/2027/'+id;
  const modelResponse=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith(base+'/models'),{timeout:90000});
  const marketResponse=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith(base+'/markets'),{timeout:90000});
  await page.goto('/games/'+league+'/2027/'+id+'?lang=ru');
  const response=await modelResponse;expect(response.status()).toBe(200);const models=await response.json();
  const mr=await marketResponse;expect(mr.status()).toBe(200);const markets=await mr.json();
  await expect(page.getByRole('tab',{name:'Разбор матча',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('group',{name:'Расчёт матча'})).toBeVisible();
  await expect(page.locator('.market-tile')).toHaveCount(4);
  const projection=(key:string)=>{const rows=models.data?.variants||[],known=(v:any)=>Number.isFinite(v.models?.[key]?.home)&&Number.isFinite(v.models?.[key]?.away);return (rows.find((v:any)=>v.stage==='CONFIRMED'&&known(v))||rows.find(known))?.models[key]};
  const m2=projection('m2');
  for(const side of ['home','away'])await expect(page.locator('[data-result='+side+']')).toHaveText(m2?m2[side].toFixed(1):'—',{timeout:30000});
  for(const side of ['HOME','AWAY']){const q=markets.data?.rows.find((q:any)=>q.period==='FT'&&q.market==='moneyline'&&q.side===side);if(q?.odds!=null)await expect(page.locator('.ml-odd').nth(side==='HOME'?0:1)).toHaveText(q.odds.toFixed(2));}
  const m4=projection('m4');if(m4){await page.getByRole('button',{name:'M4',exact:true}).click();for(const side of ['home','away'])await expect(page.locator('[data-result='+side+']')).toHaveText(m4[side].toFixed(1));}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
  fs.mkdirSync('reports/preview-account',{recursive:true});
  await page.screenshot({path:`reports/preview-account/preview-header-${league}-${info.project.name}.png`,fullPage:false});
  results.push({league,id,models:response.status(),markets:mr.status(),m2:m2?{home:m2.home,away:m2.away}:null,m4:m4?{home:m4.home,away:m4.away}:null});
 }
 expect(errors).toEqual([]);fs.writeFileSync(`reports/preview-account/preview-headers-${info.project.name}.json`,JSON.stringify({results,errors,baseURL:process.env.PLAYWRIGHT_BASE_URL},null,2));
});


test('NBA saved forecast survives every tab after the updated roster loads',async({page},info)=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const base='/api/v2/games/nba/2027/0022600131';
 const mr=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith(base+'/models'),{timeout:90000});
 const qr=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith(base+'/markets'),{timeout:90000});
 await page.goto('/games/nba/2027/0022600131?lang=en');
 const response=await mr;expect(response.status()).toBe(200);const models=(await response.json()).data.variants;expect((await qr).status()).toBe(200);
 const model=(key:string)=>{const known=(v:any)=>Number.isFinite(v.models?.[key]?.home)&&Number.isFinite(v.models?.[key]?.away);return (models.find((v:any)=>v.stage==='CONFIRMED'&&known(v))||models.find(known))?.models[key]};
 const header=page.locator('.match-forecast'),modes=header.getByRole('group',{name:'Match calculation'});
 const check=async(key:string)=>{const m=model(key);expect(m).toBeTruthy();for(const side of ['home','away'])await expect(header.locator('[data-result='+side+']')).toHaveText(m[side].toFixed(1));await expect(header.locator('.ml-odd').first()).toHaveText(/\d+\.\d{2}/);};
 await check('m2');const playersResponse=page.waitForResponse(r=>r.url().includes(base+'/players?window=season'),{timeout:120000});
 await page.getByRole('tab',{name:'Roster & scenario',exact:true}).click();const pr=await playersResponse;expect(pr.status()).toBe(200);const roster=(await pr.json()).data.roster_sync;
 await expect(page.locator('.team-panel').first()).toBeVisible({timeout:30000});
 const states=[];
 for(const name of ['Roster & scenario','Line Markets','Team Form','Segments','Player details','Roster and line changes','Data & methodology','Match preview']){
  await page.getByRole('tab',{name,exact:true}).click();await modes.getByRole('button',{name:'M2',exact:true}).click();await check('m2');
  await modes.getByRole('button',{name:'M4',exact:true}).click();await check('m4');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();states.push(name);
 }
 await page.getByRole('tab',{name:'Roster & scenario',exact:true}).click();await modes.getByRole('button',{name:'M2',exact:true}).click();await check('m2');
 await page.locator('.team-panel').first().getByRole('switch',{checked:true}).first().click();
 await modes.getByRole('button',{name:'M4',exact:true}).click();await expect(header.locator('[data-result=home]')).toHaveText('—');
 await expect(header.locator('.header-unavailable')).toContainText('original roster');
 await page.getByRole('button',{name:'Database roster',exact:true}).click();await modes.getByRole('button',{name:'M2',exact:true}).click();await check('m2');
 await page.screenshot({path:`reports/preview-account/preview-tabs-${info.project.name}.png`,fullPage:false});
 expect(errors).toEqual([]);fs.writeFileSync(`reports/preview-account/preview-tab-navigation-${info.project.name}.json`,JSON.stringify({baseURL:process.env.PLAYWRIGHT_BASE_URL,roster_sync:roster,states,m2:model('m2'),m4:model('m4'),errors},null,2));
});
