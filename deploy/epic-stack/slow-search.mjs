#!/usr/bin/env node
// Types a search letter by letter while each answer takes about half a second, so that results arrive while the search buttons spin, and
// fails when a page reports an error or its theme button is dead afterwards. deploy/epic-stack/slow-search.mjs http://localhost:47350 [answer ms] [rounds]
import { chromium } from 'playwright';
const [origin, late = 420, rounds = 3] = process.argv.slice(2); const b = await chromium.launch(); let bad = 0; const kinds = new Map();
for (const gap of [150, 420, 520, 620, 800]) for (let i = 0; i < +rounds; i++) {
	const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage(); const errors = []; const note = (m) => !/Sentry|Failed to load/.test(m) && errors.push(m.slice(0, 110)); p.on('pageerror', (e) => note(e.message)); p.on('console', (m) => m.type() === 'error' && note(m.text()));
	await p.goto(origin + '/users'); await p.waitForLoadState('networkidle');
	await p.route('**/*', async (r) => { if (!/\.js$/.test(new URL(r.request().url()).pathname)) await new Promise((f) => setTimeout(f, +late * (0.9 + Math.random() * 0.2))); await r.continue().catch(() => {}); });
	const box = p.getByRole('searchbox', { name: /search/i }).first(); await box.click(); await p.keyboard.type('coffee', { delay: gap }); await p.waitForTimeout(2500); await p.unroute('**/*');
	const label = () => p.locator('form[action="/resources/theme-switch"] button').last().innerText().catch(() => '?'); const l0 = await label(); await p.locator('form[action="/resources/theme-switch"] button').last().click({ timeout: 2000 }).catch(() => {}); await p.waitForTimeout(900); const dead = l0 === (await label());
	if (errors.length || dead) bad++; for (const e of errors) kinds.set(`${gap}: ${e}`, (kinds.get(`${gap}: ${e}`) ?? 0) + 1); if (dead) kinds.set(`${gap}: THEME BUTTON DEAD`, (kinds.get(`${gap}: THEME BUTTON DEAD`) ?? 0) + 1); await c.close();
}
console.log(origin, `answers ${late} ms: ${bad} of ${5 * rounds} rounds bad`); for (const [k, v] of kinds) console.log('  ', v, k); await b.close();
process.exit(bad ? 1 : 0);
