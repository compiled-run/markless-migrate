// Prints the original's sonner toast markup after a failed sign-in (reference for components/toaster.tsrx).
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto('http://localhost:47350/#/login');
await page.getByLabel('Email').fill('nobody@x.com');
await page.getByLabel('Password').fill('wrongpass');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.waitForTimeout(1500);
console.log(await page.evaluate(() => document.querySelector('section[aria-label^="Notifications"]').outerHTML));
await page.mouse.move(640, 780);
await page.waitForTimeout(500);
console.log(await page.evaluate(() => document.querySelector('section[aria-label^="Notifications"]').outerHTML));
await browser.close();
