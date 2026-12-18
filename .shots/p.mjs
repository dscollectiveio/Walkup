import { chromium } from '/Users/dougsmart/Projects/walkup/node_modules/playwright/index.mjs';
const b = await chromium.launch({channel:'chrome'});
const p = await b.newPage({viewport:{width:1280,height:1100}});
await p.goto('http://localhost:3100/'); await p.waitForTimeout(800);
await p.getByText('Who is Walkup built for?').scrollIntoViewIfNeeded(); await p.waitForTimeout(1500);
await p.evaluate(()=>window.scrollBy(0,500)); await p.waitForTimeout(1200);
await p.screenshot({path:'/Users/dougsmart/Projects/walkup/.shots/p.png'});
await b.close();
