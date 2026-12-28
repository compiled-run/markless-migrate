// A company's tabs, both sides, step by step: its contacts sorted by the menu (the address, the order, the button's words, the
// focus), left for another tab and come back to, Refresh; the tabs by pointer and by keys; the tabs' addresses at a phone's width.
//   node deploy/atomic-crm/tools/company-tabs.mjs [http://127.0.0.1:47360] [case,case]
import { both } from './both.mjs';

const at = (page) => new URL(page.url()).hash.replace(/^#/, '') || new URL(page.url()).pathname + new URL(page.url()).search;
const focus = (page) => page.evaluate(() => { const el = document.activeElement; return el === document.body ? 'the page' : `${el.getAttribute('role') ?? el.localName} ${el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)}${el.matches(':focus-visible') ? ', ring' : ''}`; });
const rows = (page) => page.locator('[role=tabpanel] a[href*="/show"]').evaluateAll((all) => all.map((a) => a.textContent.replace(/\s+/g, ' ').trim()));
const button = (page) => page.getByRole('button', { name: /^Sort by/ });
const items = (page) => page.getByRole('menuitem').allInnerTexts().then((all) => all.map((text) => text.replace(/\s+/g, ' ').trim()));
const tabs = (page) => page.getByRole('tab').evaluateAll((all) => all.map((tab) => `${tab.getAttribute('aria-selected')} ${tab.tabIndex}`));
const rest = (page) => page.waitForTimeout(700);

await both({
	sort: async ({ page, go, say }) => {
		await go('/companies/52/show/contacts');
		say(await button(page).innerText(), await rows(page));
		for (const item of ['Last name descending', 'First name ascending', 'First name descending', 'Last seen ascending', 'Last seen descending', 'Last name ascending']) {
			await button(page).click();
			await page.waitForTimeout(250);
			say(await items(page));
			await page.getByRole('menuitem', { name: item }).click();
			await rest(page);
			say(at(page), await button(page).innerText(), await rows(page), await focus(page));
		}
	},
	'sort by keys': async ({ page, go, say }) => {
		await go('/companies/52/show/contacts');
		await button(page).focus();
		for (const keys of [['Enter', 'ArrowDown', 'Enter'], ['Space', 'End', 'Space']]) {
			for (const key of keys) (await page.keyboard.press(key), await page.waitForTimeout(250));
			await rest(page);
			say(at(page), await button(page).innerText(), (await rows(page)).slice(0, 3), await focus(page));
		}
	},
	'another tab and back': async ({ page, go, say }) => {
		await go('/companies/52/show/contacts');
		await button(page).click();
		await page.getByRole('menuitem', { name: 'First name ascending' }).click();
		await rest(page);
		await page.evaluate(() => {
			globalThis.first = new Set();
			const look = () => (globalThis.first.add(document.querySelector('[role=tabpanel] a[href*="/show"]')?.getAttribute('href').replace('#', '')), requestAnimationFrame(look));
			look();
		});
		await page.locator('header button:has(svg.lucide-loader-circle, svg.lucide-rotate-cw, svg.lucide-refresh-cw)').first().click();
		await rest(page);
		say('refreshed', await page.evaluate(() => [...globalThis.first]), await button(page).innerText(), (await rows(page)).slice(0, 3));
		for (const name of [/deals$/, /contacts$/]) {
			await page.getByRole('tab', { name }).click();
			await rest(page);
			say(at(page), await tabs(page), await focus(page), await button(page).allInnerTexts(), (await rows(page)).slice(0, 3));
		}
	},
	'tabs by pointer and keys': async ({ page, go, say }) => {
		for (const from of ['', 'contacts', 'deals']) {
			await go(`/companies/52/show${from && `/${from}`}`);
			await page.getByRole('tab', { name: from ? 'Activity' : /contacts$/ }).click();
			await rest(page);
			say(from, at(page), await tabs(page), await focus(page));
			await go(`/companies/52/show${from && `/${from}`}`);
			await page.getByRole('tab', { selected: true }).focus();
			for (const key of ['ArrowRight', 'ArrowDown', 'Space', 'End', 'Enter', 'Home', 'ArrowLeft', 'Space']) {
				await page.keyboard.press(key);
				await rest(page);
				say(from, key, at(page), await tabs(page), await focus(page));
			}
		}
	},
	'a tab there is not': async ({ page, go, say }) => {
		await go('/companies/52/show/other');
		say(await tabs(page), await page.getByRole('tabpanel').count());
	},
	'on a phone': async ({ page, go, say }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		for (const path of ['/companies/52/show', '/companies/52/show/contacts', '/companies/52/show/deals', '/contacts/17/show/other']) {
			await go(path);
			say(path, at(page), (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim().slice(0, 900));
		}
	},
});
