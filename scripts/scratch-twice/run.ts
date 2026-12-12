// SCRATCH, not for main: one recorder on one route, three times at once from nothing; prints every value that differs.
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { captureChoices } from '../../src/convert/choices.ts';
import type { Reveal } from '../../src/convert/reveal.ts';
import { recordPrefetch } from '../../src/prefetch/record.ts';
import { limiter } from '../../src/convert/limit.ts';

const [mode, origin, route] = process.argv.slice(2) as [string, string, string];
const browser = await chromium.launch();
const once = async (n: number) => {
	const dir = await mkdtemp(join(tmpdir(), `twice-${n}-`));
	if (mode === 'prefetch') await recordPrefetch(browser, origin, route, dir);
	else {
		const kept = JSON.parse(await readFile(new URL('./reveals-root.json', import.meta.url), 'utf8')) as { reveals: Reveal[] };
		const reveal = kept.reveals.find((r) => r.key === 'radix-_R_3mbr6lb_')!;
		await captureChoices(browser, origin, route, reveal, dir, (l) => console.error(`[${n}] ${l}`), limiter(3));
	}
	const [file] = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((d) => d.isFile());
	return JSON.parse(await readFile(join(file!.parentPath, file!.name), 'utf8')) as unknown;
};
const all = mode === 'prefetch' ? await Promise.all([1, 2, 3].map(once)) : [await once(1), await once(2)];
await browser.close();
for (const [i, other] of all.slice(1).entries()) {
	const diffs: string[] = [];
	const walk = (x: unknown, y: unknown, path: string) => {
		if (x !== null && y !== null && typeof x === 'object' && typeof y === 'object') {
			for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${path}.${k}`);
		} else if (x !== y) diffs.push(`${path}: ${JSON.stringify(x)?.slice(0, 100)} / ${JSON.stringify(y)?.slice(0, 100)}`);
	};
	walk(all[0], other, '');
	console.log(`${mode} ${route} recording 1 against ${i + 2}: ${diffs.length ? `DIFFERENT, ${diffs.length} values` : 'IDENTICAL'}`);
	for (const d of diffs.slice(0, 30)) console.log(`  ${d}`);
}
