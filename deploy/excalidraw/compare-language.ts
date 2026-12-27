// Chooses a language from the main menu on the original and the port and lists the interface strings (text and labels) that differ.
// Usage: node deploy/excalidraw/compare-language.ts <old url> <new url> <language code> [state: menu | panel | help | palette]
import { chromium, type Page } from 'playwright';

const [oldUrl = 'http://127.0.0.1:4560/', newUrl = 'http://127.0.0.1:4561/', code = 'id-ID', state = 'menu'] = process.argv.slice(2);

const STATES: Record<string, (page: Page) => Promise<void>> = {
	async menu(page) {
		await page.click('[data-testid="main-menu-trigger"]');
	},
	async panel(page) {
		await page.click('[data-testid="toolbar-rectangle"]');
	},
	async help(page) {
		await page.keyboard.press('Shift+Slash');
	},
	async palette(page) {
		await page.keyboard.press('ControlOrMeta+/');
	},
};

async function strings(url: string): Promise<{ list: string[]; dir: string | null; lang: string | null; stored: string | null }> {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
		await page.goto(url, { waitUntil: 'load' });
		await page.waitForSelector('canvas.excalidraw__canvas.interactive');
		await page.waitForTimeout(1500);
		await page.click('[data-testid="main-menu-trigger"]');
		await page.selectOption('select.dropdown-select__language', code);
		await page.waitForTimeout(1500);
		await page.keyboard.press('Escape');
		await page.waitForTimeout(300);
		await STATES[state]!(page);
		await page.waitForTimeout(800);
		return await page.evaluate(() => {
			const list: string[] = [];
			const visible = (el: Element) => (el as HTMLElement).offsetParent !== null || getComputedStyle(el).position === 'fixed';
			const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				if (node instanceof Text) {
					const parent = node.parentElement;
					if (parent && !parent.closest('script, style, option') && node.data.trim() && visible(parent)) list.push(`text ${node.data.trim()}`);
				} else if (node instanceof Element && visible(node)) {
					for (const name of ['aria-label', 'title', 'placeholder']) {
						const value = node.getAttribute(name);
						if (value) list.push(`${name} ${value}`);
					}
				}
			}
			return { list, dir: document.documentElement.getAttribute('dir'), lang: document.documentElement.getAttribute('lang'), stored: localStorage.getItem('i18nextLng') };
		});
	} finally {
		await browser.close();
	}
}

const [old, port] = [await strings(oldUrl), await strings(newUrl)];
const count = (list: string[]) => list.reduce((m, s) => m.set(s, (m.get(s) ?? 0) + 1), new Map<string, number>());
const [a, b] = [count(old.list), count(port.list)];
const onlyOld = [...a].filter(([s, n]) => (b.get(s) ?? 0) < n).map(([s]) => s);
const onlyNew = [...b].filter(([s, n]) => (a.get(s) ?? 0) < n).map(([s]) => s);
console.log(`${code} ${state}: original ${old.list.length} strings, port ${port.list.length}; html dir ${old.dir}/${port.dir}, lang ${old.lang}/${port.lang}, stored ${old.stored}/${port.stored}`);
console.log(`only on the original (${onlyOld.length}):\n  ${onlyOld.join('\n  ')}`);
console.log(`only on the port (${onlyNew.length}):\n  ${onlyNew.join('\n  ')}`);
