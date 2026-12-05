import { chromium } from 'file:///C:/Users/Admin/.dsh/profiles/desktop/node_modules/playwright/index.mjs';
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: edge, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await page.goto('file:///C:/Users/Admin/AppData/Local/Temp/feiyu-ui-preview/starmap/star-map-demo.html', { waitUntil: 'load' });
await page.waitForTimeout(2600);
await page.screenshot({ path: 'C:/Users/Admin/qq-bridge/plugins/feiyu-brain/_shot-starmap-new.png' });
console.log('title', await page.title());
await browser.close();
