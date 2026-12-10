// A Radix or Base UI menu's checkbox and radio items, captured as the original renders them (the indicator only in a checked
// item), put through convert's layer step and driven through the menu ports in a real browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFragment } from 'parse5';
import type { Page } from 'playwright';
import { attr, elementChildren, outer, walk, type Element } from '../src/convert/dom.ts';
import { selectionIndicators } from '../src/convert/index.ts';
import { open, press, settled } from './base-ui-menu-harness.ts';

type Library = 'radix' | 'base';
const CHECK = '<svg class="check"></svg>';
const DOT = '<svg class="dot"></svg>';
// An item as each library renders it: Radix's data-state, Base UI's data-checked or data-unchecked; the indicator mounted only when checked.
const item = (library: Library, role: 'menuitemcheckbox' | 'menuitemradio', text: string, on: boolean) => {
	const kind = role === 'menuitemcheckbox' ? 'checkbox' : 'radio';
	const mark = on ? (library === 'radix' ? `<span data-state="checked">${kind === 'checkbox' ? CHECK : DOT}</span>` : `<span data-checked="" aria-hidden="true">${kind === 'checkbox' ? CHECK : DOT}</span>`) : '';
	const state = library === 'radix' ? ` data-state="${on ? 'checked' : 'unchecked'}"` : on ? ' data-checked=""' : ' data-unchecked=""';
	return `<div role="${role}" tabindex="-1" aria-checked="${on}"${state} data-slot="dropdown-menu-${kind}-item"><span data-slot="dropdown-menu-${kind}-item-indicator">${mark}</span>${text}</div>`;
};
const items = (library: Library) =>
	`<div role="group">${item(library, 'menuitemcheckbox', 'Email', true)}${item(library, 'menuitemcheckbox', 'SMS', false)}</div><div role="group">${item(library, 'menuitemradio', 'Card', true)}${item(library, 'menuitemradio', 'PayPal', false)}${item(library, 'menuitemradio', 'Bank', false)}</div>`;
const layer = (library: Library) =>
	library === 'radix'
		? `<div data-mm-layer="menu" hidden data-radix-popper-content-wrapper style="position:fixed;left:40px;top:100px"><div data-slot="dropdown-menu-content" role="menu" id="menu-content" aria-labelledby="menu" data-state="closed" tabindex="-1" data-radix-menu-content="">${items(library)}</div></div>`
		: `<div data-base-ui-portal hidden data-mm-layer="dd"><div role="presentation" data-base-ui-inert style="position:fixed;inset:0;user-select:none"></div><div data-side="bottom" data-align="start" role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="menu" aria-labelledby="dd" data-slot="dropdown-menu-content" data-closed>${items(library)}</div></div></div>`;
const trigger = (library: Library) =>
	library === 'radix'
		? '<main style="padding:20px"><button type="button" style="position:fixed;left:20px;top:20px" id="menu" aria-haspopup="menu" aria-expanded="false" data-state="closed" data-slot="dropdown-menu-trigger">Open</button></main>'
		: '<main style="padding:100px"><button type="button" id="dd" aria-haspopup="menu" aria-expanded="false" data-slot="dropdown-menu-trigger">Open</button></main>';

/** The layer as convert writes it. */
function converted(library: Library): string {
	const top = (parseFragment(layer(library)) as unknown as Element).childNodes[0] as unknown as Element;
	selectionIndicators(top);
	return outer(top as never);
}

const PORTS = { radix: ['radix/dropdown-menu'], base: ['base-ui/menu'] } as const;
// What a visitor reads of each item: checked or not, and whether its mark shows.
const read = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"], [role="menuitemradio"]')]
			.map((i) => `${i.textContent!.trim()}=${i.getAttribute('aria-checked')}${[...i.querySelectorAll('svg')].some((s) => s.getClientRects().length > 0) ? '✓' : ''}`)
			.join(' '),
	);

test('convert gives every unchecked checkbox and radio item of a Radix or Base UI menu a hidden copy of a checked sibling\'s indicator', () => {
	for (const library of ['radix', 'base'] as const) {
		const top = (parseFragment(converted(library)) as unknown as Element).childNodes[0] as unknown as Element;
		// Each item's mark: whether it is there, marked as the indicator, hidden, and which mark it is.
		const marks = (role: string) =>
			[...walk(top)]
				.filter((el) => attr(el, 'role') === role)
				.map((el) => {
					const mark = elementChildren(elementChildren(el)[0]!)[0];
					return mark ? `${attr(mark, 'data-mm-indicator') !== undefined ? 'marked' : 'unmarked'} ${attr(mark, 'hidden') !== undefined ? 'hidden' : 'shown'} ${attr(elementChildren(mark)[0]!, 'class')}` : 'none';
				});
		assert.deepEqual(marks('menuitemcheckbox'), ['marked shown check', 'marked hidden check'], library);
		assert.deepEqual(marks('menuitemradio'), ['marked shown dot', 'marked hidden dot', 'marked hidden dot'], library);
	}
});

for (const library of ['radix', 'base'] as const) {
	const name = library === 'radix' ? 'Radix DropdownMenu' : 'Base UI Menu';
	test(`${name}: a checkbox item toggles its checked state and mark, a radio item becomes its group's one checked item, by the pointer and by the keys, and the menu shows them when opened again`, async () => {
		const page = await open(`${trigger(library)}${converted(library)}`, PORTS[library]);
		const openMenu = async () => {
			if (await page.locator('[role="menu"]').isVisible()) return;
			await page.getByText('Open').click();
			await settled(page);
		};
		await openMenu();
		assert.equal(await read(page), 'Email=true✓ SMS=false Card=true✓ PayPal=false Bank=false');
		await page.getByText('SMS').click();
		await settled(page);
		await openMenu();
		assert.equal(await read(page), 'Email=true✓ SMS=true✓ Card=true✓ PayPal=false Bank=false');
		await page.getByText('PayPal').click();
		await settled(page);
		await openMenu();
		assert.equal(await read(page), 'Email=true✓ SMS=true✓ Card=false PayPal=true✓ Bank=false');
		assert.equal(await page.locator('[role="menuitemradio"]', { hasText: 'Card' }).getAttribute(library === 'radix' ? 'data-state' : 'data-unchecked'), library === 'radix' ? 'unchecked' : '');
		await page.getByText('Email').hover();
		await settled(page);
		await press(page, ' ');
		await openMenu();
		assert.equal(await read(page), 'Email=false SMS=true✓ Card=false PayPal=true✓ Bank=false');
		await page.close();
	});
}

test("Base UI Menu: a checked item's indicator is highlighted with its item, as Base UI's indicator carries the item's state", async () => {
	const page = await open(`${trigger('base')}${converted('base')}`, PORTS.base);
	await page.getByText('Open').click();
	await settled(page);
	await page.getByText('Email').hover();
	await settled(page);
	const lit = () => page.evaluate(() => [...document.querySelectorAll('[data-highlighted]')].map((e) => (e.matches('[role^="menuitem"]') ? e.textContent!.trim() : `mark of ${e.closest('[role^="menuitem"]')!.textContent!.trim()}`)));
	assert.deepEqual(await lit(), ['Email', 'mark of Email']);
	await page.getByText('SMS').hover();
	await settled(page);
	assert.deepEqual(await lit(), ['SMS', 'mark of SMS']);
	await page.close();
});
