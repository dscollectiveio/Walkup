import { chromium } from '/Users/dougsmart/Projects/walkup/node_modules/playwright/index.mjs';
const b = await chromium.launch({channel:'chrome'});
const p = await b.newPage({viewport:{width:1280,height:1400}});
await p.goto('http://localhost:3100/'); await p.waitForTimeout(2500);
await p.screenshot({path:'/Users/dougsmart/Projects/walkup/.shots/dash-now.png'});
await b.close();
