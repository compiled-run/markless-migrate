import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgeControlParity, type ParityControl, type ParityRow } from '../src/check/control-parity-compare.ts';

// A docs page in one scrolling frame: a sidebar of links at x 26 and an article at x 313, whose example near the top is 64 px
// shorter on the port, so everything in the article below it sits 64 px higher. The sidebar does not move.
const control = (key: string, x: number, y: number, w = 90): ParityControl => ({ key, role: 'link', name: key, layout: false, leaves: false, disabled: false, popup: false, template: 'a', type: '', hint: '', box: { x, y, w, h: 30 }, frameId: 0, pageY: y });
const ORIGINAL = [
	control('link "Accordion"', 26, 450),
	control('button "View Code"', 582, 521, 101),
	control('link "Alert Dialog"', 26, 546),
	control('link "Installation"', 313, 649, 120),
	control('link "Badge"', 26, 674),
	control('tab "Command"', 313, 702, 78),
	control('link "Breadcrumb"', 26, 706),
	control('link "Usage"', 313, 873, 75),
	control('link "Carousel"', 26, 898),
];
const moved = (list: readonly ParityControl[], by: (c: ParityControl) => number) => list.map((c) => ({ ...c, box: { ...c.box, y: c.box.y + by(c) }, pageY: c.pageY + by(c) }));
const article = (c: ParityControl) => (c.box.x > 200 ? -64 : 0);

const judged = (port: readonly ParityControl[]) => {
	const row: ParityRow = { widths: [1280], tolerance: 2, usesOnly: false, reads: [{ width: 1280, a: { list: ORIGINAL, grid: [] }, b: { list: ORIGINAL, grid: [] }, n: { list: port }, portGrid: [] }], trials: [], ms: 0 };
	return judgeControlParity('/docs/alert', row).failures.filter((f) => f.check === 'control box').map((f) => f.expected.split(':')[0]);
};

test('a shift in one column of a frame is found once, where it starts: the other column beside it, and the rest of its own column, are not moved by it', () => {
	assert.deepEqual(judged(moved(ORIGINAL, article)), ['button "View Code"']);
});

test('seeded: a sidebar link that moves on its own, beside an article that shifted, stays red', () => {
	assert.deepEqual(judged(moved(ORIGINAL, (c) => article(c) + (c.key === 'link "Badge"' ? -20 : 0))), ['button "View Code"', 'link "Badge"', 'link "Breadcrumb"']);
});

test('seeded: an article control that shifts again below the first shift stays red', () => {
	assert.deepEqual(judged(moved(ORIGINAL, (c) => article(c) + (c.key === 'link "Usage"' ? -30 : 0))), ['button "View Code"', 'link "Usage"']);
});
