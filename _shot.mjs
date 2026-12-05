import fs from 'node:fs';
import { chromium } from 'file:///C:/Users/Admin/.dsh/profiles/desktop/node_modules/playwright/index.mjs';

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: edge, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await page.goto('http://127.0.0.1:7799/', { waitUntil: 'networkidle' });
await page.screenshot({ path: 'C:/Users/Admin/qq-bridge/plugins/feiyu-brain/_shot-panel-old.png', fullPage: true });
console.log('panel', await page.title());
const file = 'C:/Users/Admin/AppData/Local/Temp/feiyu-ui-preview/starmap/star-map-demo.html';
await page.goto('file:///' + file.replace(/\\/g, '/'), { waitUntil: 'load' });
await page.waitForTimeout(1800);
await page.screenshot({ path: 'C:/Users/Admin/qq-bridge/plugins/feiyu-brain/_shot-starmap-old.png', fullPage: true });
console.log('starmap', await page.title());
await browser.close();
