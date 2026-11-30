// Real-snapshot browser acceptance. Run against the local V2 preview.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('@playwright/test');

const origin = process.env.EDGE_ATLAS_WEB || 'http://127.0.0.1:18227';
const out = process.env.EDGE_ATLAS_ARTIFACTS;
const api = '/api/backend/api/v1/public/basket/edge-atlas/v2';
const ru = new Intl.NumberFormat('ru', {style:'percent',maximumFractionDigits:1});

async function change(page,label,value) {
  const field = page.getByLabel(label,{exact:true});
  await field.waitFor();
  if (await field.inputValue() === value) return;
  await Promise.all([page.waitForResponse(r=>['/matrix','/boards'].some(p=>r.url().includes(api+p)) && r.ok()),
    field.selectOption(value)]);
  await field.waitFor();
  assert.equal(await field.inputValue(),value);
}

async function tab(page,title) {
  await page.getByRole('navigation',{name:'Раздел Edge Atlas'}).getByRole('button',{name:title,exact:true}).click();
  await page.getByRole('heading',{name:title==='Обзор'?'Лучшие направления':title,exact:true}).waitFor();
}

function cell(page,axis,market,side) {
  return page.locator(`[data-testid="matrix-cell"][data-axis="${axis}"][data-market="${market}"][data-side="${side}"]`);
}

async function capture(page,viewport,name) {
  if (out) {
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.screenshot({path:path.join(out,`${viewport}-${name}.png`),fullPage:true});
  }
}

async function inspect(page,coordinate,verifyPaging=false) {
  await coordinate.waitFor();
  const n = Number(await coordinate.getAttribute('data-n'));
  const [response] = await Promise.all([page.waitForResponse(r=>r.url().includes(api+'/lab?')&&r.ok()),coordinate.click()]);
  const data = await response.json();
  assert.equal(data.cell.n,n);
  const lab = page.getByRole('region',{name:'Edge Lab',exact:true});
  await lab.getByTestId('lab-n').waitFor();
  assert.equal(Number((await lab.getByTestId('lab-n').textContent()).replace(/\s/g,'')),n);
  assert.equal(await lab.getByTestId('lab-hit').textContent(),data.cell.hit_rate === null ? '—' : ru.format(data.cell.hit_rate));
  assert.equal(await lab.getByTestId('lab-roi').textContent(),data.cell.roi === null ? '—' : ru.format(data.cell.roi));
  const ids = await lab.locator('[data-game-id]').evaluateAll(rows=>rows.map(row=>row.dataset.gameId));
  assert.deepEqual(ids,data.matches.map(row=>row.game_id));
  assert.ok(await lab.locator('section').locator('table').evaluateAll(tables=>tables.every(table=>{
    const pane=table.closest('section');
    return table.getBoundingClientRect().right<=pane.getBoundingClientRect().right +1;
  })));

  if (verifyPaging) {
    const [page2] = await Promise.all([page.waitForResponse(r=>r.url().includes('offset=30')&&r.ok()),
      lab.getByRole('button',{name:'Дальше',exact:true}).click()]);
    const more = await page2.json();
    await lab.locator('[data-game-id]').first().waitFor();
    assert.ok(more.matches.every(row=>!ids.includes(row.game_id)));
    const firstInterval=lab.getByRole('button',{name:'[1,5; 2,5)',exact:true});
    const [band] = await Promise.all([page.waitForResponse(r=>r.url().includes('kind=interval')&&r.ok()),firstInterval.click()]);
    const selected = await band.json();
    await lab.getByTestId('lab-n').waitFor();
    assert.equal(Number((await lab.getByTestId('lab-n').textContent()).replace(/\s/g,'')),selected.cell.n);
    assert.equal(selected.cell.n, data.intervals.find(r=>r.low===1.5).n);
    assert.ok(selected.matches.every(row=>Math.abs(row.edge)>=1.5&&Math.abs(row.edge)<2.5));
  }
  return lab;
}

async function run(browser,device,width,height) {
  const page=await browser.newPage({viewport:{width,height}});
  const opening=await page.goto(origin+'/edge-atlas',{timeout:90000});
  assert.equal(opening.status(),200);
  await page.getByRole('region',{name:'Лучшие направления'}).locator('button').first().waitFor();
  await capture(page,device,'overview');

  await tab(page,'Прематч');
  await change(page,'Режим данных','EXP');
  await change(page,'Источник котировок','FONBET');
  await page.getByLabel('Модель первой карты',{exact:true}).selectOption('M4');
  const saved=page.getByTestId('saved-board');
  const m4=page.getByRole('region',{name:'M4',exact:true});
  await m4.waitFor();
  assert.deepEqual(await saved.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['M4','M1','M2']);
  await capture(page,device,'prematch');
  await inspect(page,cell(m4,'FT','TOTAL','OVER'));
  await change(page,'Режим данных','CONF');
  await m4.waitFor();
  assert.equal(await saved.count(),3);
  await change(page,'Режим данных','PAST_CONF_V2');
  await m4.getByText('205 матчей',{exact:false}).waitFor();
  await inspect(page,cell(m4,'FT','TOTAL','OVER'),true);
  await capture(page,device,'lab');
  await change(page,'Срез','ROTATION');
  await page.getByRole('region',{name:'Rotation',exact:true}).waitFor();
  assert.equal(await saved.count(),1);
  await cell(page,'Q1','TOTAL','UNDER').waitFor();

  await tab(page,'Отрезки игры');
  await change(page,'Источник котировок','ODDSPORTAL');
  assert.equal(await page.getByRole('region',{name:'Team Period',exact:true}).count(),1);
  assert.equal(await page.getByLabel('Лига',{exact:true}).inputValue(),'NBA');
  await cell(page,'Q1','TOTAL','UNDER').waitFor();
  const map=page.getByRole('table',{name:'Тепловая карта'});
  const grid=await map.evaluate(table=>{
    const rows=[...table.querySelectorAll('tr')];
    const scroller=table.parentElement;
    const header=table.querySelector('thead');
    const firstCell=table.querySelector('tbody th');
    const nextCell=table.querySelector('tbody td');
    const start=firstCell.getBoundingClientRect();
    const next=nextCell.getBoundingClientRect();
    scroller.scrollLeft=130;
    const fixed=Math.abs(start.x-firstCell.getBoundingClientRect().x)<=4;
    scroller.scrollLeft=0;
    return {widths:rows.map(r=>r.children.length),buttonCount:[...table.querySelectorAll('td')].map(td=>td.querySelectorAll('button').length),
      overflow:document.documentElement.scrollWidth>innerWidth,scrolls:scroller.scrollWidth>scroller.clientWidth,
      sticky:getComputedStyle(firstCell).position, aligned:Math.abs(start.y-next.y)<2 && next.x>=start.right,
      visibleHead:getComputedStyle(header).display==='table-header-group',fixed};
  });
  assert.ok(grid.widths.every(n=>n===9) && grid.buttonCount.every(n=>n<=1));
  assert.equal(grid.overflow,false);
  assert.ok(grid.aligned && grid.visibleHead);
  if(device==='mobile')assert.ok(grid.scrolls&&grid.sticky==='sticky'&&grid.fixed);
  await capture(page,device,'periods');
  await inspect(page,cell(page,'Q1','TOTAL','UNDER'));
  await change(page,'Периоды','HALVES');
  assert.equal(await cell(page,'Q1','TOTAL','UNDER').count(),0);

  await tab(page,'LIVE');
  await change(page,'LIVE-выборка','LIVE_M4');
  await page.getByText('NO_DATA · Нет пар', {exact:false}).waitFor();
  const coverage = page.locator('details').filter({hasText:'Покрытие данных'});
  await coverage.locator('summary').click();
  await coverage.getByText('PROJECTION_ASOF_CONTRACT_FAILED',{exact:false}).waitFor();
  await capture(page,device,'live');
  await change(page,'LIVE-выборка','MARKET_CONTROL');
  await cell(page,'FT','TOTAL','UNDER').waitFor();

  await tab(page,'Движение линии');
  await change(page,'Режим данных','MARKET_MOVEMENT');
  await change(page,'Режим движения','FIRST_OBSERVED_REACH');
  await capture(page,device,'movement');
  assert.equal(await page.getByLabel('Минимум |Δ|',{exact:true}).inputValue(),'5');

  await tab(page,'Команды');
  await change(page,'Режим данных','PERIODS_ONLY');
  await change(page,'Модель','Rotation');
  await change(page,'Период','Q1');
  const teams=page.getByRole('table',{name:'Тепловая карта'});
  await teams.waitFor();
  assert.ok(await teams.locator('tbody tr').count()>=30);
  await capture(page,device,'teams');
  const team=(await page.getByLabel('Команда',{exact:true}).locator('option').allTextContents()).find(x=>x==='Miami Heat');
  await change(page,'Команда',team);
  await change(page,'Площадка','HOME');
  await change(page,'Площадка','AWAY');
  await change(page,'Площадка','');

  await change(page,'Лига','NCAA');
  await tab(page,'Отрезки игры');
  await page.getByRole('region',{name:'Team Period',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Лига',{exact:true}).inputValue(),'NCAA');
  await page.close();
}

(async()=>{
  if(out)await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.EDGE_ATLAS_CHROME || undefined,headless:true});
  try {
    await run(browser,'desktop',1440,1000);
    await run(browser,'mobile',390,844);
    console.log('Desktop and mobile: all saved versions, three forecast boards, Rotation, Team Period, pagination and LIVE');
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
