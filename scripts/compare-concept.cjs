const {chromium}=require('@playwright/test');
const fs=require('fs');const path=require('path');const {pathToFileURL}=require('url');
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true});
const out=path.resolve('docs/per100/screenshots');fs.mkdirSync(out,{recursive:true});
const results=[];
for(const [name,viewport] of [['desktop',{width:1280,height:900}],['mobile',{width:393,height:851}]]){
 const context=await browser.newContext({viewport,serviceWorkers:'block'});const page=await context.newPage();
 let ref,current;
 for(const type of ['reference','implementation']){
  await page.goto(type==='reference'?pathToFileURL(path.resolve('docs/per100/original-concept.html')).href:'http://127.0.0.1:3000/?lang=ru');
  await page.getByRole('heading',{name:'Баскетбол, измеренный каждым владением.'}).waitFor();
  await page.screenshot({path:`${out}/${type}-${name}.png`,fullPage:true});
  const data=await page.evaluate(()=>['.top','.hero','.hero h1','.hero-vis','.cards','.feature-grid','.footer'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),c=getComputedStyle(e);return {selector:s,x:r.x,y:r.y,width:r.width,height:r.height,font:c.font,padding:c.padding,margin:c.margin}}));
  if(type==='reference')ref=data;else current=data;
 }
 results.push({viewport:name,reference:ref,implementation:current});await context.close();
}
fs.writeFileSync('docs/per100/visual-comparison.json',JSON.stringify(results,null,2));await browser.close();
})();
