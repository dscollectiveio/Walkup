import { chromium } from '/Users/dougsmart/Projects/walkup/node_modules/playwright/index.mjs';
const b = await chromium.launch({channel:'chrome'});
for (const [n,w,h] of [['d',1280,900],['m',390,844]]) {
  const p = await b.newPage({viewport:{width:w,height:h}});
  await p.goto('http://localhost:3100/'); await p.waitForTimeout(1000);
  const H = await p.evaluate(()=>document.body.scrollHeight);
  for (let y=0;y<H;y+=h){ await p.evaluate(y=>window.scrollTo(0,y),y); await p.waitForTimeout(400);}
  await p.evaluate(()=>window.scrollTo(0,0)); await p.waitForTimeout(500);
  await p.screenshot({path:`/Users/dougsmart/Projects/walkup/.shots/${n}.png`,fullPage:true});
  console.log(n,H);
}
await b.close();
