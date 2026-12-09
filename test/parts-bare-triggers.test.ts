// A trigger with no data-slot is named as the part of the one port whose bare triggers it fits, among the exports the source renders.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { body, parseDocument, walk } from '../src/convert/dom.ts';
import { bindParts, useResolver } from '../src/convert/parts.ts';
import type { PartResolver } from '../src/convert/usage.ts';

const rendering = (...exports: string[]): PartResolver => ({ name: 'test', candidates: () => [], libraries: () => new Map(), prop: () => undefined, renders: (library, name) => library === 'radix-ui' && exports.includes(name) });
const trigger = (attrs: string) => [...walk(body(parseDocument(`<button type="button" ${attrs}>Open</button>`)))].find((e) => e.tagName === 'button')!;
const bind = (resolver: PartResolver, attrs: string) => {
	useResolver(resolver);
	const uses = new Set<string>();
	return { binding: bindParts(trigger(attrs), uses), uses: [...uses] };
};

test("a bare trigger is its one port's part; one two ports' triggers fit is none; one nothing fits is not named", () => {
	const dialog = 'aria-haspopup="dialog" data-state="closed" aria-controls="radix-x"';
	assert.deepEqual(bind(rendering('Dialog.Trigger'), dialog), { binding: { extra: ['data-mm-part="dialog-trigger"'] }, uses: ['radix/dialog'] });
	// Dialog's two bare triggers are one port's: the first is the part.
	assert.deepEqual(bind(rendering('AlertDialog.Trigger', 'Dialog.Trigger'), dialog), { binding: { extra: ['data-mm-part="dialog-trigger"'] }, uses: ['radix/dialog'] });
	assert.deepEqual(bind(rendering('AlertDialog.Trigger'), dialog), { binding: { extra: ['data-mm-part="alert-dialog-trigger"'] }, uses: ['radix/dialog'] });
	// A popover's trigger fits too where the source renders one: two ports, so neither is named.
	assert.deepEqual(bind(rendering('Dialog.Trigger', 'Popover.Trigger'), dialog), { binding: undefined, uses: [] });
	assert.deepEqual(bind(rendering('Popover.Trigger'), dialog), { binding: { extra: ['data-mm-part="popover-trigger"'] }, uses: ['radix/popover'] });
	assert.deepEqual(bind(rendering('DropdownMenu.Trigger'), 'aria-haspopup="menu" data-state="closed"'), { binding: { extra: ['data-mm-part="dropdown-menu-trigger"'] }, uses: ['radix/dropdown-menu'] });
	assert.deepEqual(bind(rendering('Dialog.Trigger', 'DropdownMenu.Trigger'), 'aria-haspopup="menu"'), { binding: undefined, uses: [] });
	assert.deepEqual(bind(rendering(), dialog), { binding: undefined, uses: [] });
});
