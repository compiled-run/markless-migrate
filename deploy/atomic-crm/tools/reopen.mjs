// A deal saved or closed, and opened again: the page stays alive, without an error (Markless counts a page's nodes as it wakes;
// lib/popups.ts `takeAway`).   node deploy/atomic-crm/tools/reopen.mjs http://127.0.0.1:47380
// (15 s: on a busy machine an answer has taken five.)
import { launch } from './browser.mjs';

const A = process.argv[2]; const b = await launch(); let bad = 0;
const run = async (name, pause, how) => { const c = await b.newContext({ viewport: { width: 1280, height: 800 }, extraHTTPHeaders: { authorization: 'Basic ' + btoa('any:local') } }); await c.request.post(A + '/api/auth/login', { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } }); const p = await c.newPage(); p.setDefaultTimeout(15000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 100))); const D = p.locator('[role=dialog]'); const log = [];
 try { await p.goto(A + '/deals'); const card = p.locator('[data-rfd-draggable-id="' + name + '"]'); await card.waitFor(); await p.waitForTimeout(1200);
  if (how !== 'close') { await card.click(); await D.getByRole('link', { name: 'Edit' }).click(); await D.locator('input[name=name]').fill('Again ' + pause); await D.getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForURL(/show$|deals$/); } else { await card.click(); await p.waitForURL(/show$/); }
  if (await D.count()) { await p.keyboard.press('Escape'); await D.waitFor({ state: 'detached' }); } if (pause) await p.waitForTimeout(pause); await card.click(); await p.waitForURL(/show$/); await p.waitForTimeout(700); const before = errs.length;
  await D.getByRole('link', { name: 'Edit' }).click(); await p.waitForURL(/deals\/\d+$/); await p.keyboard.press('Escape'); await D.waitFor({ state: 'detached' }); await p.locator('header').getByRole('link', { name: 'Contacts', exact: true }).click(); await p.waitForURL(/contacts/); await p.waitForTimeout(400); await p.locator('main [role=checkbox]').first().click(); await p.waitForTimeout(200); log.push('goes on'); } catch (e) { log.push('STUCK: ' + e.message.split('\n').slice(0, 1) + ' at ' + p.url().replace(A, '')); }
 const u = [...new Set(errs)]; if (errs.length || log.some((x) => /STUCK/.test(x))) bad++; console.log(`${how ?? 'save'}, deal ${name}, again after ${pause} ms: ${log} | ${errs.length} errors ${u.slice(0, 1).join('')}`); await c.close(); };
await Promise.all([[15, 0], [20, 0], [33, 300], [6, 1000], [7, 0, 'close'], [22, 300, 'close']].map((a) => run(...a))); console.log(bad ? 'BAD ' + bad : 'ALL OK'); await b.close();
process.exit(bad ? 1 : 0);
