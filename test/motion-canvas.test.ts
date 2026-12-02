import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { judgeDrawing } from '../src/check/drawing-compare.ts';
import { compareCanvas } from '../src/check/motion-canvas.ts';
import type { ElementSnapshot } from '../src/check/types.ts';

const element: ElementSnapshot = { id: 1, role: '', name: '', tag: 'canvas', text: '', path: 'main/canvas', box: { x: 0, y: 0, width: 400, height: 200 }, style: {} };
const [W, H] = [40, 20];

// A dark 6x6 square crossing a light canvas once every 2 s, drawn `row` pixels down, starting `delay` ms in.
function track(delay: number, row = 7): { element: ElementSnapshot; width: number; height: number; frames: { t: number; data: Uint8Array }[] } {
	const frames = [];
	for (let t = 0; t <= 6_000; t += 33) {
		const data = new Uint8Array(W * H * 4).fill(238);
		const x = t < delay ? -100 : Math.floor((((t - delay) % 2_000) / 2_000) * (W - 6));
		for (let y = row; y < row + 6; y++) for (let i = x; i < x + 6; i++) if (i >= 0 && i < W && y < H) data.fill(34, (y * W + i) * 4, (y * W + i) * 4 + 3);
		frames.push({ t, data });
	}
	return { element, width: W, height: H, frames };
}

test('the same drawing started later matches frame for frame once shifted, and reports how much later; a drawing in another place does not match at any shift', () => {
	const late = compareCanvas(track(0), track(400), track(0));
	assert.equal(late?.verdict, 'same');
	assert.ok(Math.abs(late!.gap.ms - 400) <= 40, JSON.stringify(late));
	assert.ok(late!.gap.spread <= 40, JSON.stringify(late));
	const low = compareCanvas(track(0), track(0, 12), track(0));
	assert.equal(low?.verdict, 'differs');
	assert.ok(low!.best.median > 0.03, JSON.stringify(low));
});

// A white 60x40 canvas with a dark 10x10 square at `at`, or none.
function canvasPng(at?: number): Buffer {
	const png = new PNG({ width: 60, height: 40 });
	png.data.fill(255);
	if (at !== undefined) for (let y = 10; y < 20; y++) for (let x = at; x < at + 10; x++) png.data.fill(30, (y * 60 + x) * 4, (y * 60 + x) * 4 + 3);
	return PNG.sync.write(png);
}

test('the drawing journey is judged from its row: the same pixels pass, a canvas the drag left alone or drew elsewhere is a behaviour row, two old runs that differ are not compared', () => {
	const viewport = { name: 'desktop', width: 1280, height: 800, isMobile: false };
	const journey = { box: { x: 0, y: 0, width: 60, height: 40 }, tool: { role: 'button', name: 'Rectangle', nth: 0 }, from: { x: 10, y: 10 }, to: { x: 20, y: 20 }, steps: 12 };
	const drew = (at: number) => ({ before: canvasPng(), after: canvasPng(at) });
	const judge = (olds: { before: Buffer; after: Buffer }[], next: { before: Buffer; after: Buffer }) => judgeDrawing('/', viewport, { journey, tried: [], olds, next });
	const same = judge([drew(5), drew(5)], drew(5));
	assert.deepEqual(same.failures, []);
	assert.equal(same.drawing?.verdict, 'same');
	assert.equal(same.drawing?.journey, 'click button "Rectangle", then drag from (10, 10) to (20, 20) on the canvas at (0, 0) 60x40');
	const ignored = judge([drew(5), drew(5)], { before: canvasPng(), after: canvasPng() });
	assert.equal(ignored.failures[0]?.dimension, 'behaviour');
	assert.match(ignored.failures[0]!.actual, /^new: the canvas did not change after the drag \(4\.2% of the canvas differs from the old drawing\)$/);
	assert.equal(ignored.shots.length, 1);
	const elsewhere = judge([drew(5), drew(5)], drew(30));
	assert.match(elsewhere.failures[0]!.actual, /^new: 8\.3% of the canvas differs from the old drawing after the same drag$/);
	const unstable = judge([drew(5), drew(30)], drew(5));
	assert.match(unstable.failures[0]!.actual, /^could not be compared: the same drag drew different pixels on two old runs/);
	assert.equal(unstable.drawing?.verdict, 'not compared');
	assert.deepEqual(judgeDrawing('/', viewport, { tried: ['a drag with the tool the page starts with: the canvas did not change'], olds: [] }), { failures: [], shots: [] });
});
