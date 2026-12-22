#!/usr/bin/env node
// accept-intended.mjs: records the last check's findings of difference 6 (linked pages load ahead, the owner's choice of 2026-12-22;
// examples/epic-stack-LOG.md, proposed differences) in deploy/epic-stack/accepted.json, one entry a finding: its route, role, viewport,
// step and result as they were, no pattern. Only two shapes are taken:
//   - press a link, then a second one before the first one's page has arrived: the first link is gone, as its page is on the screen;
//   - press a link, then go back before its page has arrived: back on the page checked, where the original skips it. Two things
//     may come with it, being on that page still: the pressed link's own hover colour fades (the mouse is on it), and a signed-out
//     visitor's first page says "Light" where a reload says "System" (the original's getTheme does so without any cookie).
// Every other result of those steps (another page, an error) stays red. A link the port lacks is still red where it is pressed alone.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const state = join(here, '../../examples/epic-stack-markless/.migrate');
const file = join(here, 'accepted.json');
const report = JSON.parse(readFileSync(join(state, 'report.json'), 'utf8'));
const { accepted } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { accepted: [] };
const REASON = "Difference 6: linked pages load ahead and show at the press, so nothing happens 'before the page has arrived' (11-13 ms a note switch against 63-166 ms without, over Wi-Fi).";

const second = /^(?:click|press \w+ on) (link "[^"]*"(?: #\d+)?), then link "[^"]*"(?: #\d+)? before the first one's page has arrived(?:, after arriving .*)?$/;
const back = /^(?:click|press \w+ on) (link "[^"]*"(?: #\d+)?), then go back before its page has arrived(?:, after arriving .*)?$/;
const intended = (f) => {
	const link = second.exec(f.check)?.[1];
	if (link) return f.actual === `${link} could not be used: missing: it is not on the page`;
	const pressed = back.exec(f.check)?.[1];
	if (!pressed) return false;
	const kept = f.role === 'signed-in' ? [''] : ['', '; kept in the browser: (no change)'];
	const first = f.role === 'signed-in' ? [''] : ['', '; against a fresh load of where it ended: shows + - button "Light": | + - text: Light | - - button "System": | - - text: System'];
	const hover = ['', `; moves while the page changes: ${pressed} background-color`];
	return kept.some((k) => first.some((l) => hover.some((h) => f.actual === `URL ${f.route}${k}${l}${h}`)));
};

let added = 0;
for (const f of report.routes.flatMap((r) => r.failures.map((x) => ({ ...x, route: x.route ?? r.route, role: x.role ?? r.role })))) {
	if (f.accepted || !intended(f)) continue;
	const entry = { route: f.route, ...(f.role ? { role: f.role } : {}), dimension: f.dimension, check: f.check, ...(f.viewport ? { viewport: f.viewport } : {}), match: { actual: f.actual }, reason: REASON, by: 'the owner', date: '2026-12-22', ...(f.id ? { id: f.id } : {}) };
	const same = (a) => ['route', 'role', 'dimension', 'check', 'viewport'].every((k) => a[k] === entry[k]) && a.match.actual === entry.match.actual;
	if (accepted.some(same)) continue;
	accepted.push(entry);
	added++;
}
writeFileSync(file, `${JSON.stringify({ accepted }, null, '\t')}\n`);
copyFileSync(file, join(state, 'accepted.json'));
console.log(`${added} added, ${accepted.length} in all`);
