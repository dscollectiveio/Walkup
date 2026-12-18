import { chromium } from '/Users/dougsmart/Projects/walkup/node_modules/playwright/index.mjs';
const b = await chromium.launch({channel:'chrome'});
const p = await b.newPage({viewport:{width:390,height:500}});
await p.goto('http://localhost:3100/'); await p.waitForTimeout(1000);
await p.getByRole('button',{name:'Open menu'}).click();
await p.screenshot({path:'/Users/dougsmart/Projects/walkup/.shots/mm.png'});
await p.getByRole('link',{name:'Pricing'}).click(); await p.waitForTimeout(800);
console.log('open after click:', await p.getByRole('button',{name:'Close menu'}).count());
await b.close();
