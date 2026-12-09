// Base UI Menu: the arrows on the trigger of a menu that is already open (useListNavigation listens on the trigger too).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { menu, open, press, settled, state } from './base-ui-menu-harness.ts';

test('Base UI Menu: with the menu a press opened, ArrowDown on the trigger moves the highlight and focus to the first item, each time focus is back on the trigger', async () => {
	const page = await open(menu(['Profile', 'Billing', 'Settings']), ['base-ui/menu']);
	await page.locator('#dd').click();
	await settled(page);
	await page.locator('#dd').focus();
	await settled(page);
	assert.equal(await state(page), 'true focus=trigger:Open highlighted=-');
	await press(page, 'ArrowDown');
	assert.equal(await state(page), 'true focus=Profile highlighted=Profile');
	await press(page, 'ArrowDown');
	assert.equal(await state(page), 'true focus=Billing highlighted=Billing');
	await page.locator('#dd').focus();
	await press(page, 'ArrowDown');
	assert.equal(await state(page), 'true focus=Profile highlighted=Profile', 'from the start again, as Base UI does');
	await page.close();
});

test('Base UI Menu: ArrowUp on the trigger of an open menu with nothing highlighted goes to the last item', async () => {
	const page = await open(menu(['Profile', 'Billing', 'Settings']), ['base-ui/menu']);
	await page.locator('#dd').click();
	await settled(page);
	await page.locator('#dd').focus();
	await press(page, 'ArrowUp');
	assert.equal(await state(page), 'true focus=Settings highlighted=Settings');
	await page.close();
});

test('seeded: the arrows on a closed trigger still open the menu on its first or last item, and Escape still closes it', async () => {
	const page = await open(menu(['Profile', 'Billing', 'Settings']), ['base-ui/menu']);
	await page.locator('#dd').focus();
	await press(page, 'ArrowDown');
	assert.equal(await state(page), 'true focus=Profile highlighted=Profile');
	await press(page, 'Escape');
	assert.equal(await state(page), 'false focus=trigger:Open highlighted=-');
	await page.close();
});
