// Scratch only: the responsiveness stage's own measurement of the controls round 18 found red, the old page against each
// build of the port, the builds taken in turn on one runner.
import { chromium } from 'playwright';
import { defaultEnv, LAUNCH } from '../../src/check/browser.ts';
import { blocker } from '../../src/check/trackers.ts';
import { checkResponsiveness } from '../../src/check/responsiveness.ts';

const BLOCK = process.env.BLOCK!.split(/\s+/).filter((w) => w && w !== '--block');
const sides = process.argv.slice(2).map((a) => ({ name: a.split('=')[0]!, origin: a.split('=')[1]! }));
const CONTROLS = ['Help ?', 'Hand (panning tool)', 'Selection', 'Rectangle', 'Diamond', 'Ellipse', 'Arrow', 'Line', 'Draw', 'Text', 'Sticky note', 'Eraser', 'Live collaboration...'];
const journeys = CONTROLS.map((name) => ({ name: `click ${name}`, steps: [{ action: 'click' as const, target: { role: 'button', name, nth: 0 } }], expected: [{ url: '/', added: [], removed: [] }] }));
const browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
const env = (origin: string) => defaultEnv(origin, { block: blocker({ add: BLOCK }) });
const rounds = Number(process.env.ROUNDS ?? 3);
for (let round = 1; round <= rounds; round++) {
	for (const side of sides) {
		const { responsiveness, failures } = await checkResponsiveness(browser, { old: env('http://127.0.0.1:4560'), new: env(side.origin) }, '/', journeys as never);
		const med = (xs: readonly { ms: number }[]) => [...xs].map((x) => x.ms).sort((a, b) => a - b)[Math.floor(xs.length / 2)];
		const cells = responsiveness.controls.map((c) => `${c.control.replace(/^button /, '')} ${c.speeds.map((s) => `${s.speed === 'desktop' ? 'd' : 'm'} ${med(s.old)}/${med(s.new)}`).join(' ')}`);
		console.log(`round ${round} ${side.name}: ${failures.length} red (benchmarkIndex ${responsiveness.benchmarkIndex ?? '-'})`);
		for (const f of failures) console.log(`   red: ${f.check}`);
		console.log(`   ${cells.join('\n   ')}`);
	}
}
await browser.close();
