import { chromium } from 'playwright';
const b = await chromium.launch(); const p = await b.newPage(); await p.goto('http://localhost:33033'); console.log(await p.title()); await b.close();
