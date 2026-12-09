// mountsBaseDrawer reads a layer's markup once however many pages mount it: each answer is still that markup's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountsBaseDrawer, type Reveal } from '../src/convert/reveal.ts';

const used = (key: string, ...bodies: string[]): Reveal => ({ key, path: [0], action: 'click', viewport: 'desktop', added: bodies.map((html) => ({ into: 'body' as const, before: -1, html })) });
const DRAWER = '<div role="dialog" data-base-ui-portal=""><div data-swipe-direction="down">Drawer</div></div>';
const PALETTE = `<div role="dialog"><div role="listbox">${'<div role="option">Page</div>'.repeat(50)}</div></div>`;
// As long as the drawer's markup, and differing from it in one character only.
const LIKE = DRAWER.replace('data-swipe-direction', 'data-swipe-directiom');

test("whether a use mounted a drawer is its markup's answer, however often and in whatever order pages ask", () => {
	for (const order of [[DRAWER, PALETTE, LIKE], [LIKE, PALETTE, DRAWER], [PALETTE, LIKE, DRAWER]]) {
		for (let page = 0; page < 3; page++) {
			for (const html of order) assert.equal(mountsBaseDrawer(used(`k${page}`, html)), html === DRAWER, `${html.slice(0, 40)} on page ${page}`);
		}
	}
	// A use mounting several layers mounted a drawer when any of them holds one; markup put in place is not a layer.
	assert.equal(mountsBaseDrawer(used('both', PALETTE, DRAWER)), true);
	assert.equal(mountsBaseDrawer({ ...used('inline'), added: [{ into: [0, 1], before: -1, html: DRAWER }] }), false);
});
