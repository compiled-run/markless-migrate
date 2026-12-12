// Same input on the original and the port: choose a tool, set properties from its panel, draw; then the static and interactive canvases
// compared pixel by pixel, with the clock, Math.random and crypto.getRandomValues frozen the same way on both pages.
// Usage: node deploy/excalidraw/compare-panel.ts <old url> <new url> [out dir]
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import pixelmatch from 'pixelmatch';
import { chromium, firefox, webkit, type Browser, type Page } from 'playwright';
import { PNG } from 'pngjs';
import { ROWS, type Fixture, type Row } from './inventory.ts';

const [oldUrl = 'http://127.0.0.1:4560/', newUrl = 'http://127.0.0.1:4561/', out = join(process.env.HOME ?? '.', 'reports/excalidraw-port')] = process.argv.slice(2);
const SIZE = { width: 1280, height: 800 };
// A phone journey's name starts with PHONE: 390x844, touch, a phone's user agent and pointer.
const PHONE = 'phone: ';
const PHONE_CONTEXT = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
// A journey whose name starts with AT_LOAD runs on Lighthouse's phone throttling (slow 4G, 4x CPU) and starts as soon as the page
// paints, not once it has loaded: on the port that is before the engine has arrived.
const AT_LOAD = 'at load, throttled: ';
const THROTTLE = { network: { offline: false, latency: 562.5, downloadThroughput: (1.6 * 1024 * 1024 * 0.9) / 8, uploadThroughput: (750 * 1024 * 0.9) / 8 }, cpu: 4 };

const FREEZE = () => {
	let seed = 42;
	const next = () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	Date.now = () => 1700000000000;
	Math.random = next;
	crypto.getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
		if (array) {
			const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
			for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(next() * 256);
		}
		return array;
	};
};

type Step = (page: Page) => Promise<void>;
/** A checkpoint inside a journey: the scene and canvases are compared here as well as at the end. */
const MARK: Step = async () => {};

// Every painted frame of the journey, after load: whether the welcome screen shows and where the context menu is (a screen that flashes in
// and out, or a menu painted at one place then another, within one interaction), consecutive repeats dropped.
const FRAMES = () => {
	const seen: string[] = [];
	(window as unknown as { __frames: string[] }).__frames = seen;
	const tick = () => {
		const welcome = [...document.querySelectorAll('.welcome-screen-center')].some((el) => el.checkVisibility());
		const menu = [...document.querySelectorAll('.context-menu')].find((el) => el.checkVisibility())?.getBoundingClientRect();
		// Menus and popovers shown at once: a doubled menu counts twice.
		const popups = [...document.querySelectorAll('.dropdown-menu, .tool-popover-content, .properties-content')].filter((el) => el.checkVisibility()).length;
		const frame = `welcome ${welcome ? 'shown' : 'hidden'}${menu ? `, menu at ${Math.round(menu.x)},${Math.round(menu.y)}` : ''}${popups ? `, ${popups} popup${popups > 1 ? 's' : ''}` : ''}`;
		if (seen.at(-1) !== frame) seen.push(frame);
		requestAnimationFrame(tick);
	};
	requestAnimationFrame(tick);
};
// Without the File System Access API both sides save through a download and open through a file input, which the browser lets a test see.
const NO_FILE_SYSTEM_ACCESS = () => {
	for (const name of ['showSaveFilePicker', 'showOpenFilePicker', 'showDirectoryPicker']) delete (window as unknown as Record<string, unknown>)[name];
};
const downloads = new WeakMap<Page, { name: string; body: Buffer }[]>();
/** A step whose file download is kept, to be compared with the other side's. */
const saving = (step: Step): Step => async (page) => {
	const saved = page.waitForEvent('download', { timeout: 5000 });
	await step(page);
	const download = await saved;
	const path = await download.path();
	const { readFile } = await import('node:fs/promises');
	downloads.set(page, [...(downloads.get(page) ?? []), { name: download.suggestedFilename(), body: await readFile(path) }]);
};
/** A step that opens a file chooser and gives it this file. */
const choosing = (file: string, step: Step): Step => async (page) => {
	const chooser = page.waitForEvent('filechooser', { timeout: 5000 });
	await step(page);
	await (await chooser).setFiles(file);
	await page.waitForTimeout(800);
};
const PANEL = '.selected-shape-actions';
// The port writes the phone layout's toolbar and menu button too, hidden at this width: a control is the one shown.
const press = (page: Page, selector: string) => page.locator(selector).locator('visible=true').first().click();
const key = (k: string): Step => (page) => page.keyboard.press(k);
const tool = (name: string): Step => (page) => press(page, `[data-testid="toolbar-${name}"]`);
const pick = (color: string): Step => (page) => page.click(`${PANEL} [data-testid="color-top-pick-${color}"]`);
const fill = (style: string): Step => (page) => page.click(`${PANEL} [data-testid="fill-${style}"]`);
const radio = (name: string, i: number): Step => (page) => page.locator(`${PANEL} input[type="radio"][name="${name}"]`).nth(i).locator('xpath=..').click();
const opacity = (value: number): Step => (page) => page.locator(`${PANEL} input[data-testid="opacity"]`).locator('visible=true').first().fill(String(value));
const drag = (x0: number, y0: number, x1: number, y1: number): Step => async (page) => {
	await page.mouse.move(x0, y0);
	await page.mouse.down();
	for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8);
	await page.mouse.up();
};
const action = (label: string): Step => (page) => page.click(`${PANEL} button[aria-label="${label}"]`);
const layer = (i: number): Step => (page) => page.locator(`${PANEL} .zIndexButton`).nth(i).click();
const menuItem = (testId: string): Step => async (page) => {
	await press(page, '[data-testid="main-menu-trigger"]');
	await press(page, `[data-testid="${testId}"]`);
};
const preference = (label: string): Step => async (page) => {
	await press(page, '[data-testid="main-menu-trigger"]');
	await press(page, '.dropdown-menu__submenu-trigger');
	await page.locator('.excalidraw-main-menu-preferences-submenu [role="menuitem"]').filter({ hasText: label }).locator('visible=true').first().click();
	await page.keyboard.press('Escape');
};
const canvasColour = (hex: string): Step => async (page) => {
	await press(page, '[data-testid="main-menu-trigger"]');
	await press(page, '[aria-label="Canvas background"][data-openpopup="canvasBackground"]');
	await page.locator('input.color-picker-input[aria-label="Canvas background"]').locator('visible=true').first().fill(hex);
};
const zoomItem = (testId: string): Step => async (page) => {
	await press(page, '[data-testid="zoom-menu-trigger"]');
	await press(page, `[data-testid="${testId}"]`);
};
const type = (text: string): Step => (page) => page.keyboard.type(text);
// A reload with what the page saved in browser storage; every frame of the new load is recorded from its first.
const reload: Step = async (page) => {
	await page.addInitScript(FRAMES);
	await page.reload({ waitUntil: 'load' });
	await page.waitForSelector('canvas.excalidraw__canvas.interactive');
	await page.waitForTimeout(1500);
};
const move = (x: number, y: number): Step => (page) => page.mouse.move(x, y);
const button = (text: string): Step => (page) => page.getByRole('button', { name: text, exact: true }).click();
const THREE: readonly Step[] = [tool('rectangle'), drag(300, 300, 400, 400), tool('ellipse'), drag(460, 340, 560, 440), tool('diamond'), drag(700, 280, 820, 380), drag(250, 250, 850, 470)];
const TWO: readonly Step[] = [tool('rectangle'), drag(300, 300, 400, 400), tool('rectangle'), drag(500, 300, 600, 400), drag(250, 250, 650, 450)];
const click = (x: number, y: number): Step => (page) => page.mouse.click(x, y);
type Touch = { x: number; y: number };
/** Touch points moved together in 8 steps from `from` to `to`, as CDP touch events (one finger draws, two pinch). */
const touches = (from: readonly Touch[], to: readonly Touch[]): Step => async (page) => {
	const cdp = await page.context().newCDPSession(page);
	const at = (t: number) => from.map((f, i) => ({ x: f.x + (to[i]!.x - f.x) * t, y: f.y + (to[i]!.y - f.y) * t, id: i }));
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
	for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 8) });
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await cdp.detach();
};
const touchDrag = (x0: number, y0: number, x1: number, y1: number): Step => touches([{ x: x0, y: y0 }], [{ x: x1, y: y1 }]);
/** One finger held still past the long-press delay, then lifted. */
const hold = (x: number, y: number): Step => async (page) => {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 0 }] });
	await page.waitForTimeout(800);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await cdp.detach();
};
const tap = (selector: string): Step => (page) => page.locator(selector).locator('visible=true').first().tap();
const tapAt = (x: number, y: number): Step => (page) => page.touchscreen.tap(x, y);
const rightClick = (x: number, y: number): Step => (page) => page.mouse.click(x, y, { button: 'right' });
const contextItem = (testId: string): Step => (page) => page.click(`.context-menu [data-testid="${testId}"]`);
const shade = (i: number): Step => (page) => page.locator('.color-picker-content--default.shades > button:visible').nth(i).click();

const fontText: readonly Step[] = [tool('text'), click(500, 400), type('Fonts 0123'), key('Escape'), (page) => press(page, '[data-testid="font-family-code"]')];
const showFonts: Step = (page) => press(page, '[data-testid="font-family-show-fonts"]');
const fontRow = (page: Page, name: string) => page.locator(`[role="menu"] button[title="${name}"]`).locator('visible=true').first();
const hoverFont = (name: string): Step => async (page) => {
	const box = await fontRow(page, name).boundingBox();
	if (!box) throw new Error(`no row ${name}`);
	await page.mouse.move(box.x + 20, box.y + box.height / 2);
	await page.mouse.move(box.x + 30, box.y + box.height / 2);
};
const pickFont = (name: string): Step => (page) => fontRow(page, name).click();
// Texts in the given families written to browser storage, as an older drawing left them.
const savedTexts = (families: readonly number[]): Step => (page) =>
	page.evaluate((list) => {
		const text = (family: number, i: number) => ({ id: `t${i}`, type: 'text', x: 200, y: 150 + i * 120, width: 300, height: 45, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null, index: `a${i}`, roundness: null, seed: i + 1, version: 1, versionNonce: i + 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, text: 'Old font 0123', fontSize: 36, fontFamily: family, textAlign: 'left', verticalAlign: 'top', containerId: null, originalText: 'Old font 0123', autoResize: true, lineHeight: 1.25 });
		localStorage.setItem('excalidraw', JSON.stringify(list.map(text)));
	}, families);
// A step with a key held down through it (Shift, Alt, Control or Meta while a drag happens).
const held = (k: string, step: Step): Step => async (page) => {
	await page.keyboard.down(k);
	await step(page);
	await page.keyboard.up(k);
};
const dblclick = (x: number, y: number): Step => (page) => page.mouse.dblclick(x, y);
const RECT: readonly Step[] = [tool('rectangle'), drag(400, 300, 640, 480)];
// A rectangle with a solid red background, to pick a colour from (the panel's red, solid fill), deselected.
const RED_RECT: readonly Step[] = [tool('rectangle'), (page) => page.click(`${PANEL} button[data-openpopup="elementBackground"]`), (page) => page.locator('.color-picker-content [data-testid="color-red"]:visible').first().click(), key('Escape'), fill('solid'), drag(300, 300, 450, 420), key('Escape')];
const THREE_CLICKS = (name: string): readonly Step[] => [tool(name), click(300, 300), click(450, 350), click(600, 300), key('Escape')];
const BOXES: readonly Step[] = [tool('rectangle'), drag(300, 300, 450, 420), tool('rectangle'), drag(700, 300, 850, 420)];
// Edits of an element already on the canvas, each also undone: the gesture on the original's handles, points and labels.
const EDITS: Readonly<Record<string, readonly Step[]>> = {
	'arrow by three clicks, its middle point dragged': [...THREE_CLICKS('arrow'), drag(450, 350, 450, 480)],
	'line by three clicks, its middle point dragged': [...THREE_CLICKS('line'), drag(450, 350, 450, 480)],
	'arrow drawn, its segment midpoint dragged adds a point': [tool('arrow'), drag(300, 300, 600, 300), drag(450, 300, 450, 420)],
	'line by three clicks, a segment midpoint dragged adds a point': [...THREE_CLICKS('line'), drag(375, 325, 360, 420)],
	'line by three clicks, double-click opens the line editor, its end point dragged': [...THREE_CLICKS('line'), dblclick(450, 350), drag(600, 300, 650, 200)],
	'line by three clicks, Enter opens the line editor, its end point dragged': [...THREE_CLICKS('line'), key('Enter'), drag(600, 300, 650, 200)],
	'arrow by three clicks, Ctrl/Cmd+Enter opens the line editor, its end point dragged': [...THREE_CLICKS('arrow'), key('ControlOrMeta+Enter'), drag(600, 300, 650, 200)],
	'line editor open, Alt-click adds a point': [...THREE_CLICKS('line'), key('Enter'), held('Alt', click(700, 360))],
	'line editor open, a point clicked then deleted': [...THREE_CLICKS('line'), key('Enter'), click(450, 350), key('Delete')],
	'arrow by three clicks, its end point dragged with Shift (angle locked)': [...THREE_CLICKS('arrow'), held('Shift', drag(600, 300, 680, 230))],
	'rectangle, its bottom-right handle dragged': [...RECT, drag(648, 488, 700, 540)],
	'rectangle, its corner dragged with Shift (aspect kept)': [...RECT, held('Shift', drag(648, 488, 720, 500))],
	'rectangle, its corner dragged with Alt (from the centre)': [...RECT, held('Alt', drag(648, 488, 700, 540))],
	'rectangle, its right edge dragged': [...RECT, drag(646, 390, 720, 390)],
	'rectangle, its rotation handle dragged': [...RECT, drag(520, 284, 600, 260)],
	'rectangle, its rotation handle dragged with Shift (15 degree steps)': [...RECT, held('Shift', drag(520, 284, 600, 260))],
	'rectangle moved by a drag': [...RECT, drag(500, 300, 560, 360)],
	'rectangle moved with Shift (one axis)': [...RECT, held('Shift', drag(500, 300, 580, 330))],
	'rectangle Alt-dragged: a duplicate': [...RECT, held('Alt', drag(500, 300, 700, 400))],
	'rectangle moved by arrow keys, Shift+arrow for larger steps': [...RECT, key('ArrowRight'), key('ArrowDown'), key('Shift+ArrowRight')],
	'arrow between two rectangles, both ends bound': [...BOXES, tool('arrow'), drag(455, 360, 695, 360)],
	'arrow between two rectangles, then the right one moved': [...BOXES, tool('arrow'), drag(455, 360, 695, 360), click(1000, 700), drag(780, 305, 780, 500)],
	'arrow end point dragged onto a rectangle binds it': [tool('rectangle'), drag(700, 300, 850, 420), tool('arrow'), drag(300, 360, 500, 360), drag(500, 360, 705, 360)],
	'elbow arrow between two rectangles': [...BOXES, tool('arrow'), radio('arrowtypes', 2), drag(455, 360, 695, 360)],
	'elbow arrow between two rectangles, the right one moved down': [...BOXES, tool('arrow'), radio('arrowtypes', 2), drag(455, 360, 695, 360), click(1000, 700), drag(780, 305, 780, 520)],
	'elbow arrow drawn bent, its middle segment dragged': [tool('arrow'), radio('arrowtypes', 2), drag(300, 300, 600, 450), drag(450, 375, 520, 375)],
	'rectangle with a label, a click on the label edits it at the caret': [...RECT, dblclick(520, 390), type('Hi'), key('Escape'), dblclick(520, 390), type('X'), key('Escape')],
	'text, a click on it edits it at the caret': [tool('text'), click(500, 400), type('Hello'), key('Escape'), click(510, 412), type('Z'), key('Escape')],
	'text, double-click on it edits it': [tool('text'), click(500, 400), type('Hello'), key('Escape'), click(1000, 700), dblclick(510, 412), type('Z'), key('Escape')],
	'two rectangles grouped, Alt-dragged: the group duplicated': [...TWO, key('ControlOrMeta+g'), held('Alt', drag(350, 350, 350, 560))],
	'two rectangles grouped, double-click enters the group, one moved': [...TWO, key('ControlOrMeta+g'), click(1000, 700), dblclick(350, 302), drag(350, 302, 350, 520)],
	'three shapes box-selected, resized together from a corner': [...THREE, drag(830, 468, 900, 540)],
	'three shapes box-selected, rotated together': [...THREE, drag(540, 245, 640, 230)],
};
const undoRedo = (steps: readonly Step[]): readonly Step[] => [...steps, MARK, key('ControlOrMeta+z'), MARK, key('ControlOrMeta+Shift+z')];
const SCENE_FILE = join(import.meta.dirname, 'fixtures/scene.excalidraw');
const IMAGE_FILE = join(import.meta.dirname, 'fixtures/image.png');
const exportButton = (i: number): Step => (page) => page.locator('.ImageExportModal__settings__buttons__button').locator('visible=true').nth(i).click();
// Files out and in: each download compared with the original's, each opened file's scene compared after it loads.
const FILES: Readonly<Record<string, readonly Step[]>> = {
	'rectangle drawn, Export image, PNG downloaded': [...RECT, key('Escape'), menuItem('image-export-button'), saving(exportButton(0))],
	'rectangle drawn, Export image, SVG downloaded': [...RECT, key('Escape'), menuItem('image-export-button'), saving(exportButton(1))],
	'rectangle drawn, Export image with background off, dark mode, scale 2, PNG downloaded': [...RECT, key('Escape'), menuItem('image-export-button'), (page) => page.click('label[for="exportBackgroundSwitch"] ~ div .Switch'), (page) => page.click('label[for="exportDarkModeSwitch"] ~ div .Switch'), (page) => page.locator('input[name="exportScale"]').nth(1).locator('xpath=..').click(), saving(exportButton(0))],
	'rectangle selected, Export image, only the selection as PNG': [...RECT, tool('ellipse'), drag(700, 300, 800, 400), menuItem('image-export-button'), saving(exportButton(0))],
	'rectangle drawn, Save to, Save to file downloaded': [...RECT, menuItem('json-export-button'), saving((page) => press(page, 'button.Card-button[title="Save to file"]'))],
	'rectangle drawn, Cmd/Ctrl+S saves the file': [...RECT, saving(key('ControlOrMeta+s'))],
	'rectangle drawn, Cmd/Ctrl+Shift+E, PNG downloaded': [...RECT, key('ControlOrMeta+Shift+e'), saving(exportButton(0))],
	'empty canvas, Open, a saved scene chosen': [choosing(SCENE_FILE, menuItem('load-button'))],
	'empty canvas, Cmd/Ctrl+O, a saved scene chosen': [choosing(SCENE_FILE, key('ControlOrMeta+o'))],
	'empty canvas, the welcome screen Open, a saved scene chosen': [choosing(SCENE_FILE, (page) => press(page, '.welcome-screen-menu-item:has-text("Open")'))],
	'a scene opened from a file, then undone and redone': [choosing(SCENE_FILE, menuItem('load-button')), MARK, key('ControlOrMeta+z'), MARK, key('ControlOrMeta+Shift+z')],
};
const FIXTURES: Readonly<Record<Fixture, readonly Step[]>> = {
	empty: [],
	rectangle: [tool('rectangle'), drag(400, 300, 640, 480)],
	label: [tool('rectangle'), drag(400, 300, 640, 480), key('Enter'), type('Hello'), key('Escape')],
	text: [tool('text'), click(500, 400), type('Hello'), key('Escape')],
	arrow: [tool('arrow'), drag(400, 300, 640, 420)],
	line: [tool('line'), drag(400, 300, 640, 420)],
	freedraw: [tool('freedraw'), drag(400, 300, 640, 480), key('Escape')],
	two: [tool('rectangle'), drag(300, 300, 400, 400), tool('rectangle'), drag(500, 300, 600, 400), drag(250, 250, 650, 450)],
	group: [tool('rectangle'), drag(300, 300, 400, 400), tool('rectangle'), drag(500, 300, 600, 400), drag(250, 250, 650, 450), key('ControlOrMeta+g')],
	locked: [tool('rectangle'), drag(400, 300, 640, 480), key('ControlOrMeta+Shift+l')],
	sticky: [key('Escape'), key('n'), click(600, 400), key('Escape')],
};
// Where the context menu is opened for each fixture: on the selection, or on the empty canvas.
const MENU_AT: Readonly<Record<Fixture, readonly [number, number]>> = { empty: [1000, 650], rectangle: [520, 390], label: [520, 390], text: [515, 412], arrow: [520, 360], line: [520, 360], freedraw: [520, 390], two: [350, 350], group: [350, 350], locked: [400, 390], sticky: [600, 400] };
const THEN: Readonly<Record<NonNullable<Row['then']>, readonly Step[]>> = {
	draw: [drag(700, 200, 900, 350)],
	click: [click(520, 390)],
	type: [type('Typed'), key('Escape')],
	text: [click(800, 250), type('Typed'), key('Escape')],
	link: [type('excalidraw.com'), key('Enter')],
	find: [type('Hello')],
	erase: [drag(380, 390, 420, 390)],
	'drag-selection': [drag(250, 250, 700, 520)],
	pan: [drag(700, 600, 500, 500)],
};
const paletteRun = (label: string): Step => async (page) => {
	await page.keyboard.press('ControlOrMeta+/');
	await page.keyboard.type(label);
	await page.waitForTimeout(200);
	await page.keyboard.press('Enter');
};
const menuRun = (fixture: Fixture, label: string): Step => async (page) => {
	const [x, y] = MENU_AT[fixture];
	await page.mouse.click(x, y, { button: 'right' });
	if (!label) return;
	await page.locator('.context-menu li').filter({ hasText: label }).locator('visible=true').first().click();
};
/** The inventory's rows the panel runs from their data: the fixture, then the keys, palette entry or menu item, then what follows. */
const inventoryJourney = (row: Row): readonly Step[] | undefined => {
	if (row.journey || row.reason || !row.fixture) return undefined;
	const action = row.keys ? row.keys.map(key) : row.palette !== undefined ? [paletteRun(row.palette)] : row.menu !== undefined ? [menuRun(row.fixture, row.menu)] : undefined;
	return action && undoRedo([...FIXTURES[row.fixture], ...action, ...(row.then ? THEN[row.then] : [])]);
};
const inventoryName = (row: Row): string => `${row.source}: ${row.name}`;
// A tool chosen by its toolbar button, or from More tools when the toolbar does not show it.
const toolButton = (name: string): Step => async (page) => {
	const shown = page.locator(`.App-toolbar [data-testid="toolbar-${name}"]`).locator('visible=true');
	if (await shown.count()) return shown.first().click();
	await press(page, '.App-toolbar__extra-tools-trigger');
	await page.locator(`.dropdown-menu [data-testid="toolbar-${name}"]`).locator('visible=true').first().click();
};
// A drag that passes through every point (a lasso loop, a sketched shape).
const path = (points: readonly (readonly [number, number])[]): Step => async (page) => {
	const [first, ...rest] = points;
	await page.mouse.move(first![0], first![1]);
	await page.mouse.down();
	for (const [x, y] of rest) await page.mouse.move(x, y, { steps: 4 });
	await page.mouse.up();
};
const middleDrag = (x0: number, y0: number, x1: number, y1: number): Step => async (page) => {
	await page.mouse.move(x0, y0);
	await page.mouse.down({ button: 'middle' });
	await page.mouse.move(x1, y1, { steps: 8 });
	await page.mouse.up({ button: 'middle' });
};
const wheel = (dx: number, dy: number, at: readonly [number, number] = [640, 400]): Step => async (page) => {
	await page.mouse.move(at[0], at[1]);
	await page.mouse.wheel(dx, dy);
	await page.waitForTimeout(100);
};
// A file dropped on the canvas, as the browser delivers one dragged from the desktop.
const dropFile = (file: string, name: string, at: readonly [number, number]): Step => async (page) => {
	const body = readFileSync(file, 'utf8');
	await page.evaluate(({ body, name, at }) => {
		const transfer = new DataTransfer();
		transfer.items.add(new File([body], name, { type: '' }));
		const target = document.elementFromPoint(at[0], at[1])!;
		for (const type of ['dragenter', 'dragover', 'drop']) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at[0], clientY: at[1], dataTransfer: transfer }));
	}, { body, name, at });
	await page.waitForTimeout(500);
};
const TEXT_AT = (x: number, y: number, text: string): readonly Step[] => [tool('text'), click(x, y), type(text)];
// An image file on the page as a File: dropped on the canvas, or pasted with the pointer over it.
const imageEvent = (kind: 'drop' | 'paste', at: readonly [number, number]): Step => async (page) => {
	const body = readFileSync(IMAGE_FILE).toString('base64');
	await page.mouse.move(at[0], at[1]);
	await page.evaluate(({ body, kind, at }) => {
		const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
		const transfer = new DataTransfer();
		transfer.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
		if (kind === 'paste') document.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
		else {
			const target = document.elementFromPoint(at[0], at[1])!;
			for (const type of ['dragenter', 'dragover', 'drop']) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at[0], clientY: at[1], dataTransfer: transfer }));
		}
	}, { body, kind, at });
	await page.waitForTimeout(1200);
};
// An image inserted by 9 from the picker: it lands at the middle of the canvas, selected.
const pause = (ms: number): Step => (page) => page.waitForTimeout(ms);
/**
 * A step on the image as it lies on screen (where insertImages placed it varies from run to run): its box read from the saved scene and
 * the saved scroll (at zoom 1), once the debounced save has written them.
 */
const onImage = (step: (box: { left: number; top: number; right: number; bottom: number }) => Step): Step => async (page) => {
	await page.waitForTimeout(400);
	const box = await page.evaluate(() => {
		const image = (JSON.parse(localStorage.getItem('excalidraw') || '[]') as { type: string; isDeleted: boolean; x: number; y: number; width: number; height: number }[]).findLast((el) => el.type === 'image' && !el.isDeleted);
		const { scrollX = 0, scrollY = 0 } = JSON.parse(localStorage.getItem('excalidraw-state') || '{}') as { scrollX?: number; scrollY?: number };
		return image && { left: image.x + scrollX, top: image.y + scrollY, right: image.x + image.width + scrollX, bottom: image.y + image.height + scrollY };
	});
	if (!box) throw new Error('no image on the canvas');
	await step(box)(page);
};
// A file picker opens only on a live input: a key held while the port's engine was still arriving is replayed later without one, so the
// picker journeys wait for the editor (busy machines start it late).
const IMAGE: readonly Step[] = [pause(2500), choosing(IMAGE_FILE, key('9')), pause(600)];
const TOOL_USES: Readonly<Record<string, readonly Step[]>> = {
	selection: [...RECT, key('Escape'), toolButton('selection'), drag(300, 250, 700, 520)],
	rectangle: [toolButton('rectangle'), drag(400, 300, 640, 480)],
	diamond: [toolButton('diamond'), drag(400, 300, 640, 480)],
	ellipse: [toolButton('ellipse'), drag(400, 300, 640, 480)],
	arrow: [toolButton('arrow'), drag(400, 300, 640, 420)],
	line: [toolButton('line'), drag(400, 300, 640, 420)],
	freedraw: [toolButton('freedraw'), drag(400, 300, 640, 480), key('Escape')],
	text: [toolButton('text'), click(500, 400), type('Hello'), key('Escape')],
	eraser: [...RECT, toolButton('eraser'), drag(380, 390, 420, 390)],
	hand: [...RECT, toolButton('hand'), drag(700, 600, 500, 500)],
	lasso: [...RECT, key('Escape'), toolButton('lasso'), path([[350, 250], [700, 260], [720, 530], [360, 540], [350, 260]])],
	stickynote: [toolButton('stickynote'), click(600, 400), key('Escape')],
	frame: [toolButton('frame'), drag(300, 250, 700, 550)],
	laser: [toolButton('laser'), drag(400, 300, 640, 480)],
	bucketfill: [...RECT, toolButton('bucketfill'), click(520, 390)],
	autoshape: [toolButton('autoshape'), path([[400, 300], [640, 302], [642, 480], [402, 482], [400, 302]])],
};
// The inventory rows that need more than a fixture and a key: each named as its row names it, each also undone and redone.
const ROW_JOURNEYS: Readonly<Record<string, readonly Step[]>> = Object.fromEntries(Object.entries({
	'text tool, two lines with Enter': [...TEXT_AT(500, 400, 'One'), key('Enter'), type('Two'), key('Escape')],
	// The not-ported list's behaviours no journey ran: the eye dropper picking from the canvas, the bucket fill's B and Alt, images
	// resized, flipped and duplicated, the lasso crossing a shape and moving what it took.
	'red rectangle drawn, rectangle tool, Shift+G, a pick on it, a second rectangle': [...RED_RECT, tool('rectangle'), key('Shift+G'), pause(300), click(375, 360), drag(600, 300, 750, 420)],
	'red rectangle drawn, rectangle tool, the stroke picker\'s eye dropper, a pick on it, a second rectangle': [...RED_RECT, tool('rectangle'), (page: Page) => page.click(`${PANEL} button[data-openpopup="elementStroke"]`), (page: Page) => press(page, '.color-picker__eyedropper, .excalidraw-eye-dropper-trigger'), pause(300), click(375, 360), drag(600, 300, 750, 420)],
	'bucket fill, B twice, a fill in a rectangle': [...RECT, key('Escape'), toolButton('bucketfill'), key('b'), key('b'), click(520, 390)],
	'red rectangle drawn, bucket fill, Alt held, a pick on it, a fill in a second rectangle': [...RED_RECT, tool('rectangle'), drag(600, 300, 750, 420), key('Escape'), toolButton('bucketfill'), held('Alt', click(375, 360)), click(675, 360)],
	'image inserted, its corner dragged out': [...IMAGE, onImage((b) => drag(b.right + 4, b.bottom + 4, b.right + 80, b.bottom + 60))],
	'image inserted, flipped with Shift+H': [...IMAGE, key('Shift+H')],
	'image inserted, duplicated with Cmd/Ctrl+D': [...IMAGE, key('ControlOrMeta+d')],
	'image inserted, Export image, SVG downloaded': [...IMAGE, key('Escape'), menuItem('image-export-button'), saving(exportButton(1))],
	'two rectangles, the lasso crossing the first': [...BOXES, key('Escape'), toolButton('lasso'), path([[250, 360], [400, 250], [420, 480], [250, 360]])],
	'two rectangles, the lasso around the second, then it dragged': [...BOXES, key('Escape'), toolButton('lasso'), path([[650, 250], [900, 250], [900, 470], [650, 470], [650, 250]]), drag(775, 300, 775, 200)],
	'image inserted by 9, chosen in the file picker': [...IMAGE],
	'image tool, its button, an image chosen': [pause(2500), choosing(IMAGE_FILE, toolButton('image'))],
	'image inserted from the command palette': [pause(2500), choosing(IMAGE_FILE, paletteRun('Insert image'))],
	'an image file pasted on the canvas': [imageEvent('paste', [500, 350])],
	'an image file dropped on the canvas': [imageEvent('drop', [500, 350])],
	'image inserted, Enter, its corner cropped, Enter': [...IMAGE, key('Enter'), pause(300), onImage((b) => drag(b.right + 1, b.bottom + 1, b.right - 55, b.bottom - 40)), key('Enter')],
	'image inserted, Enter, its corner cropped, the image dragged inside its crop, Enter': [...IMAGE, key('Enter'), pause(300), onImage((b) => drag(b.right + 1, b.bottom + 1, b.right - 55, b.bottom - 40)), onImage((b) => drag(b.left + 60, b.top + 50, b.left + 30, b.top + 30)), key('Enter')],
	'image inserted, double-clicked, its side cropped, Escape': [...IMAGE, onImage((b) => dblclick((b.left + b.right) / 2, (b.top + b.bottom) / 2)), pause(300), onImage((b) => drag((b.left + b.right) / 2, b.bottom + 1, (b.left + b.right) / 2, b.bottom - 40)), key('Escape')],
	'text tool, two lines with Shift+Enter': [...TEXT_AT(500, 400, 'One'), key('Shift+Enter'), type('Two'), key('Escape')],
	'text tool, finished with Cmd/Ctrl+Enter': [...TEXT_AT(500, 400, 'Done'), key('ControlOrMeta+Enter')],
	'Q, rectangle tool, two rectangles': [key('q'), tool('rectangle'), drag(300, 300, 400, 400), drag(500, 300, 600, 400)],
	'arrow drawn into a rectangle with Cmd/Ctrl held, not bound': [...RECT, tool('arrow'), held('ControlOrMeta', drag(200, 390, 520, 390))],
	'rectangle, Space held, the canvas dragged': [...RECT, held('Space', drag(800, 600, 600, 500))],
	'rectangle, the canvas dragged with the middle button': [...RECT, middleDrag(800, 600, 600, 500)],
	'text copied, pasted as plain text': [...TEXT_AT(500, 400, 'Plain'), key('ControlOrMeta+a'), key('ControlOrMeta+c'), key('Escape'), key('Escape'), move(800, 600), key('ControlOrMeta+Shift+v')],
	'two rectangles, the second Shift-clicked into the selection': [...BOXES, click(300, 360), held('Shift', click(700, 360))],
	'two rectangles grouped, Cmd/Ctrl-click selects one inside': [...TWO, key('ControlOrMeta+g'), key('Escape'), held('ControlOrMeta', click(300, 350))],
	'two rectangles grouped, Cmd/Ctrl box-selects inside': [...TWO, key('ControlOrMeta+g'), key('Escape'), held('ControlOrMeta', drag(280, 280, 420, 420))],
	'red rectangle, styles copied and pasted onto an ellipse by keys': [tool('rectangle'), pick('#e03131'), drag(300, 300, 450, 420), key('ControlOrMeta+Alt+c'), tool('ellipse'), drag(700, 300, 850, 420), key('ControlOrMeta+Alt+v')],
	'rectangle, the wheel scrolls down and right': [...RECT, wheel(120, 240)],
	'rectangle, Cmd/Ctrl+wheel zooms in at the pointer': [...RECT, held('ControlOrMeta', wheel(0, -200, [520, 390]))],
	'rectangle, Shift+wheel scrolls sideways': [...RECT, held('Shift', wheel(0, 240))],
	'text on the clipboard, pasted on the canvas': [...TEXT_AT(500, 400, 'Clip'), key('ControlOrMeta+a'), key('ControlOrMeta+c'), key('Escape'), key('Escape'), move(800, 600), key('ControlOrMeta+v')],
	'a saved scene dropped on the canvas': [dropFile(SCENE_FILE, 'scene.excalidraw', [640, 400])],
	'rectangle drawn with Shift: a square': [tool('rectangle'), held('Shift', drag(400, 300, 640, 480))],
	'rectangle drawn with Alt: from the centre': [tool('rectangle'), held('Alt', drag(500, 400, 640, 480))],
	'line drawn with Shift: its angle locked': [tool('line'), held('Shift', drag(400, 300, 640, 330))],
	...Object.fromEntries(Object.entries(TOOL_USES).map(([name, steps]) => [`${name} tool, its button, used once`, steps])),
}).map(([name, steps]) => [name, undoRedo(steps)]));
const INVENTORY = Object.fromEntries(ROWS.flatMap((row) => {
	const steps = inventoryJourney(row);
	return steps ? [[inventoryName(row), steps]] : [];
}).concat(Object.entries(ROW_JOURNEYS)));
const UNDONE = Object.fromEntries(Object.entries(EDITS).map(([name, steps]) => [`${name}; undone; redone`, undoRedo(steps)]));
const JOURNEYS: Readonly<Record<string, readonly Step[]>> = {
	...UNDONE,
	...FILES,
	...INVENTORY,
	'rectangle panel open, every property set, no drawing': [tool('rectangle'), pick('#e03131'), pick('#ffc9c9'), radio('stroke-width', 2), radio('strokeStyle', 1), radio('sloppiness', 0), radio('edges', 0), opacity(60)],
	'rectangle, every captured shape property, draw': [tool('rectangle'), pick('#e03131'), pick('#ffc9c9'), radio('stroke-width', 2), radio('strokeStyle', 1), radio('sloppiness', 0), radio('edges', 0), opacity(60), drag(400, 300, 640, 480)],
	'rectangle, every shape property, draw': [tool('rectangle'), pick('#e03131'), pick('#ffc9c9'), fill('cross-hatch'), radio('stroke-width', 2), radio('strokeStyle', 1), radio('sloppiness', 0), radio('edges', 0), opacity(60), drag(400, 300, 640, 480)],
	'rectangle, stroke colour': [tool('rectangle'), pick('#1971c2'), drag(400, 300, 640, 480)],
	'rectangle, background, solid fill': [tool('rectangle'), pick('#a5d8ff'), fill('solid'), drag(400, 300, 640, 480)],
	'rectangle, background, hachure fill': [tool('rectangle'), pick('#b2f2bb'), fill('hachure'), drag(400, 300, 640, 480)],
	'rectangle, thin stroke': [tool('rectangle'), radio('stroke-width', 0), drag(400, 300, 640, 480)],
	'rectangle, dotted stroke': [tool('rectangle'), radio('strokeStyle', 2), drag(400, 300, 640, 480)],
	'rectangle, cartoonist': [tool('rectangle'), radio('sloppiness', 2), drag(400, 300, 640, 480)],
	'rectangle, opacity 30': [tool('rectangle'), pick('#ffec99'), opacity(30), drag(400, 300, 640, 480)],
	'diamond, colours, sharp edges': [tool('diamond'), pick('#2f9e44'), pick('#ffec99'), radio('edges', 0), drag(400, 300, 640, 480)],
	'ellipse, colours, bold dashed': [tool('ellipse'), pick('#f08c00'), pick('#a5d8ff'), radio('stroke-width', 2), radio('strokeStyle', 1), drag(400, 300, 640, 480)],
	'arrow, sharp, stroke colour': [tool('arrow'), pick('#e03131'), radio('arrowtypes', 0), drag(400, 300, 640, 480)],
	'line, dashed, architect': [tool('line'), radio('strokeStyle', 1), radio('sloppiness', 0), drag(400, 300, 640, 480)],
	'pen, stroke colour, constant pressure': [tool('freedraw'), pick('#1971c2'), radio('strokeOptions.variability', 0), drag(400, 300, 640, 480)],
	'text, large, right aligned, colour': [tool('text'), pick('#e03131'), radio('font-size', 2), radio('text-align', 2), click(500, 400), type('Hello'), key('Escape')],
	'arrow panel open': [tool('arrow'), pick('#1971c2'), radio('arrowtypes', 2)],
	'text panel open': [tool('text'), radio('font-size', 3), radio('text-align', 1)],
	'rectangle drawn, then stroke, background, bold, dotted from the selection panel': [tool('rectangle'), drag(400, 300, 640, 480), pick('#e03131'), pick('#a5d8ff'), radio('stroke-width', 2), radio('strokeStyle', 2)],
	'rectangle drawn, then cartoonist, sharp, opacity 50 from the selection panel': [tool('rectangle'), drag(400, 300, 640, 480), radio('sloppiness', 2), radio('edges', 0), opacity(50)],
	'diamond drawn, then green background from the selection panel': [tool('diamond'), drag(400, 300, 640, 480), pick('#b2f2bb')],
	'ellipse drawn, then architect, dashed from the selection panel': [tool('ellipse'), drag(400, 300, 640, 480), radio('sloppiness', 0), radio('strokeStyle', 1)],
	'arrow drawn, then elbow arrow type from the selection panel': [tool('arrow'), drag(400, 300, 640, 480), radio('arrowtypes', 2)],
	'line drawn, then blue stroke, bold from the selection panel': [tool('line'), drag(400, 300, 640, 480), pick('#1971c2'), radio('stroke-width', 2)],
	'two filled rectangles, the second sent to back': [tool('rectangle'), pick('#ffc9c9'), drag(400, 300, 640, 480), tool('rectangle'), pick('#a5d8ff'), drag(500, 380, 740, 560), layer(0)],
	'two filled rectangles, the second sent backward': [tool('rectangle'), pick('#ffc9c9'), drag(400, 300, 640, 480), tool('rectangle'), pick('#a5d8ff'), drag(500, 380, 740, 560), layer(1)],
	'rectangle drawn, duplicated from the panel': [tool('rectangle'), drag(400, 300, 640, 480), action('Duplicate')],
	'rectangle drawn, deleted from the panel': [tool('rectangle'), drag(400, 300, 640, 480), action('Delete')],
	'help dialog from the main menu': [menuItem('help-menu-item')],
	'help dialog from the menu, then Escape': [menuItem('help-menu-item'), key('Escape')],
	'help dialog from ?, then a press on the backdrop': [key('Shift+Slash'), click(20, 400)],
	'export image dialog from the main menu': [menuItem('image-export-button')],
	'main menu open': [(page) => press(page, '[data-testid="main-menu-trigger"]')],
	'Preferences submenu open': [(page) => press(page, '[data-testid="main-menu-trigger"]'), (page) => page.locator('.dropdown-menu__submenu-trigger').locator('visible=true').first().click()],
	'Preferences, Toggle grid, then a rectangle off the grid': [preference('Toggle grid'), tool('rectangle'), drag(403, 297, 617, 463)],
	'canvas background colour picker open': [(page) => press(page, '[data-testid="main-menu-trigger"]'), (page) => page.click('[aria-label="Canvas background"][data-openpopup="canvasBackground"]')],
	'canvas background typed as ffd8a8, then a rectangle': [canvasColour('ffd8a8'), key('Escape'), key('Escape'), tool('rectangle'), drag(400, 300, 640, 480)],
	'zoom menu, Zoom in, then a rectangle': [zoomItem('zoom-menu-zoomIn'), tool('rectangle'), drag(400, 300, 640, 480)],
	'More tools open': [(page) => press(page, '[title="More tools"]')],
	'three shapes box-selected, Align left from the panel': [...THREE, action('Align left')],
	'three shapes box-selected, Center vertically from the panel': [...THREE, action('Center vertically')],
	'three shapes box-selected, Distribute horizontally from the panel': [...THREE, action('Distribute horizontally')],
	'three shapes box-selected, Align top by key': [...THREE, key('ControlOrMeta+Shift+ArrowUp')],
	'two rectangles grouped from the panel, then dragged together': [...TWO, action('Group selection'), drag(350, 350, 350, 520)],
	'two rectangles grouped by key, ungrouped from the panel, then one dragged': [...TWO, key('ControlOrMeta+g'), action('Ungroup selection'), click(1000, 700), drag(350, 350, 350, 520)],
	'text typed, then very large from the selection panel': [tool('text'), click(500, 400), type('Hello'), key('Escape'), radio('font-size', 3)],
	'rectangle drawn, Reset the canvas, Confirm': [tool('rectangle'), drag(400, 300, 640, 480), menuItem('clear-canvas-button'), button('Confirm')],
	'rectangle drawn, Reset the canvas, Cancel': [tool('rectangle'), drag(400, 300, 640, 480), menuItem('clear-canvas-button'), button('Cancel')],
	'rectangle drawn, a link added from the panel': [tool('rectangle'), drag(400, 300, 640, 480), action('Add link'), type('excalidraw.com'), key('Enter')],
	'rectangle drawn, copied and pasted at the pointer': [tool('rectangle'), drag(400, 300, 640, 480), key('ControlOrMeta+c'), move(900, 600), key('ControlOrMeta+v')],
	'rectangle drawn, cut and pasted at the pointer': [tool('rectangle'), drag(400, 300, 640, 480), key('ControlOrMeta+x'), move(900, 600), key('ControlOrMeta+v')],
	'arrow from a rectangle, then the rectangle moved': [tool('rectangle'), pick('#ffc9c9'), drag(300, 300, 500, 450), tool('arrow'), drag(400, 375, 800, 375), click(1000, 700), drag(350, 320, 350, 520)],
	'export image: background off, dark mode on, scale 3': [menuItem('image-export-button'), (page) => page.click('label[for="exportBackgroundSwitch"] ~ div .Switch'), (page) => page.click('label[for="exportDarkModeSwitch"] ~ div .Switch'), (page) => page.locator('.ImageExportModal .RadioGroup__choice').nth(2).click()],
	'rectangle drawn, export image dialog': [tool('rectangle'), pick('#e03131'), drag(400, 300, 640, 480), key('Escape'), menuItem('image-export-button')],
	'rectangle drawn, panned out of view, Scroll back to content': [tool('rectangle'), drag(300, 450, 500, 600), tool('hand'), drag(100, 400, 1200, 400), (page) => page.click('.scroll-back-to-content')],
	'command palette from the main menu': [menuItem('command-palette-button')],
	'command palette by key, then Escape': [key('ControlOrMeta+/'), key('Escape')],
	'Save to dialog from the main menu': [menuItem('json-export-button')],
	'Find on canvas from the main menu': [menuItem('search-menu-button')],
	'rectangle drawn, double-click inside, text typed in it, Escape': [tool('rectangle'), drag(400, 300, 640, 480), (page) => page.mouse.dblclick(520, 390), type('Hello inside'), key('Escape')],
	'rectangle drawn, Enter, text typed in it, Escape': [tool('rectangle'), drag(400, 300, 640, 480), key('Enter'), type('Typed after Enter'), key('Escape')],
	'small ellipse with a background, double-click, long text grows it': [tool('ellipse'), pick('#ffc9c9'), drag(500, 350, 580, 400), (page) => page.mouse.dblclick(540, 375), type('A label long enough to wrap inside the ellipse'), key('Escape')],
	'rectangle with text inside, then moved': [tool('rectangle'), drag(400, 300, 640, 480), key('Enter'), type('Moves along'), key('Escape'), drag(420, 310, 520, 410)],
	'rectangle with text inside, double-click to edit it again': [tool('rectangle'), drag(400, 300, 640, 480), key('Enter'), type('First'), key('Escape'), click(1000, 700), (page) => page.mouse.dblclick(520, 390), type('Second'), key('Escape')],
	'free text, double-click on empty canvas': [(page) => page.mouse.dblclick(300, 600), type('Free text'), key('Escape')],
	'rectangle tool, stroke colour picker open': [tool('rectangle'), (page) => page.click(`${PANEL} button[data-openpopup="elementStroke"]`)],
	'rectangle tool, stroke picker, red from the palette, draw': [tool('rectangle'), (page) => page.click(`${PANEL} button[data-openpopup="elementStroke"]`), (page) => page.locator('.color-picker-content [data-testid="color-red"]').first().click(), key('Escape'), drag(400, 300, 640, 480)],
	'rectangle tool, background picker, hex typed, draw': [tool('rectangle'), (page) => page.click(`${PANEL} button[data-openpopup="elementBackground"]`), (page) => page.locator('.color-picker-content input.color-picker-input:visible').fill('845ef7'), key('Escape'), drag(400, 300, 640, 480)],
	'ellipse drawn, background from the panel, cross-hatch fill': [tool('ellipse'), drag(400, 300, 640, 480), pick('#ffc9c9'), fill('cross-hatch')],
	'arrow tool, start arrowhead triangle, draw': [tool('arrow'), (page) => page.click(`${PANEL} button[aria-label="arrowhead_start"]`), (page) => page.locator('.picker-content .picker-option:visible').nth(2).click(), key('Escape'), drag(400, 300, 640, 480)],
	'arrow tool, start arrowhead triangle chosen': [tool('arrow'), (page) => page.click(`${PANEL} button[aria-label="arrowhead_start"]`), (page) => page.locator('.picker-content .picker-option:visible').nth(2).click()],
	'arrow drawn, end arrowhead none from the selection panel': [tool('arrow'), drag(400, 300, 640, 480), (page) => page.click(`${PANEL} button[aria-label="arrowhead_end"]`), (page) => page.locator('.picker-content .picker-option:visible').nth(0).click()],
	'a rectangle and an arrow box-selected, red stroke and bold from the panel': [tool('rectangle'), drag(300, 300, 400, 400), tool('arrow'), drag(460, 350, 620, 350), drag(250, 250, 680, 470), pick('#e03131'), radio('stroke-width', 2)],
	'a rectangle and a text box-selected, large font from the panel': [tool('rectangle'), drag(300, 300, 400, 400), tool('text'), click(500, 350), type('Hello'), key('Escape'), drag(250, 250, 680, 470), radio('font-size', 2)],
	'text tool, Normal font, typed': [tool('text'), (page) => page.click(`${PANEL} [data-testid="font-family-normal"]`), click(500, 400), type('Hello Nunito'), key('Escape')],
	'text tool, Code font, typed': [tool('text'), (page) => page.click(`${PANEL} [data-testid="font-family-code"]`), click(500, 400), type('Hello code'), key('Escape')],
	'text typed, then Normal font from the selection panel': [tool('text'), click(500, 400), type('Hello'), key('Escape'), (page) => page.click(`${PANEL} [data-testid="font-family-normal"]`)],
	'rectangle with text inside, then Code font from the panel': [tool('rectangle'), drag(400, 300, 640, 480), key('Enter'), type('Label'), key('Escape'), (page) => page.click(`${PANEL} [data-testid="font-family-code"]`)],
	[`${PHONE}load`]: [],
	[`${PHONE}R, a rectangle by touch`]: [key('r'), touchDrag(240, 300, 370, 450)],
	[`${PHONE}tap Rectangle, a rectangle by touch`]: [tap('[data-testid="toolbar-rectangle"]'), touchDrag(240, 300, 370, 450)],
	[`${PHONE}tap Draw, a pen stroke by touch`]: [tap('[data-testid="toolbar-freedraw"]'), touchDrag(240, 350, 370, 420)],
	[`${PHONE}tap Arrow, an arrow by touch`]: [tap('[data-testid="toolbar-arrow"]'), touchDrag(240, 350, 370, 420)],
	[`${PHONE}a rectangle, then tapped to select it`]: [key('r'), touchDrag(240, 300, 370, 450), tapAt(240, 380)],
	[`${PHONE}main menu tapped open`]: [tap('[data-testid="main-menu-trigger"]')],
	[`${PHONE}a rectangle, then pinched to zoom in`]: [key('r'), touchDrag(240, 300, 370, 450), touches([{ x: 270, y: 400 }, { x: 340, y: 400 }], [{ x: 240, y: 400 }, { x: 370, y: 400 }])],
	[`${PHONE}a rectangle, Escape, then a long press on its edge`]: [key('r'), touchDrag(240, 300, 370, 450), key('Escape'), hold(240, 380)],
	[`${PHONE}a rectangle, then two fingers pan`]: [key('r'), touchDrag(240, 300, 370, 450), touches([{ x: 270, y: 500 }, { x: 340, y: 500 }], [{ x: 270, y: 600 }, { x: 340, y: 600 }])],
	'canvas right-click, context menu open': [rightClick(700, 300)],
	'canvas right-click away from where the menu was captured': [rightClick(300, 500)],
	'rectangle drawn, then a reload: the saved scene, no welcome screen': [tool('rectangle'), drag(300, 300, 450, 420), reload],
	'text written, then a reload': [tool('text'), click(500, 400), type('Owner text'), key('Escape'), reload],
	'rectangle drawn, undo, redo': [tool('rectangle'), drag(300, 300, 450, 420), key('ControlOrMeta+z'), key('ControlOrMeta+Shift+z')],
	'rectangle drawn, then each tool in turn and back to selection': [tool('rectangle'), drag(300, 300, 450, 420), tool('ellipse'), tool('text'), tool('hand'), tool('selection')],
	'rectangle drawn, Help opened and closed by Escape': [tool('rectangle'), drag(300, 300, 450, 420), key('Escape'), key('?'), key('Escape')],
	'rectangle drawn, the Library sidebar opened and closed': [tool('rectangle'), drag(300, 300, 450, 420), (page) => press(page, 'button.sidebar-trigger__label-element'), (page) => press(page, '[data-testid="sidebar-close"]')],
	[`${PHONE}a rectangle by touch, then a reload`]: [tap('[data-testid="toolbar-rectangle"]'), touchDrag(100, 350, 250, 500), reload],
	'two shapes, the minimap opened': [tool('rectangle'), drag(300, 200, 500, 350), tool('ellipse'), drag(700, 400, 900, 600), key('Escape'), (page) => press(page, '[data-testid="button-minimap"]')],
	'two shapes, the minimap opened, the view panned by the wheel': [tool('rectangle'), drag(300, 200, 500, 350), tool('ellipse'), drag(700, 400, 900, 600), key('Escape'), (page) => press(page, '[data-testid="button-minimap"]'), move(640, 300), (page) => page.mouse.wheel(0, 300)],
	'two shapes, the minimap opened, dragged inside it': [tool('rectangle'), drag(300, 200, 500, 350), tool('ellipse'), drag(700, 400, 900, 600), key('Escape'), (page) => press(page, '[data-testid="button-minimap"]'), drag(116, 696, 46, 636)],
	'the minimap from the context menu, in dark mode': [tool('rectangle'), drag(300, 200, 500, 350), key('Escape'), key('Alt+Shift+d'), rightClick(700, 300), contextItem('minimap')],
	'text in Code, the picker opened, Nunito hovered': [...fontText, showFonts, hoverFont('Nunito')],
	'text in Code, Nunito hovered then left': [...fontText, showFonts, hoverFont('Nunito'), move(1100, 700)],
	'text in Code, Nunito clicked in the picker': [...fontText, showFonts, pickFont('Nunito')],
	'text in Code, Lilita One clicked in the picker': [...fontText, showFonts, pickFont('Lilita One')],
	'text in Code, Excalifont clicked in the picker': [...fontText, showFonts, pickFont('Excalifont')],
	'text, the picker by keys: ArrowDown twice, Enter': [...fontText, showFonts, key('ArrowDown'), key('ArrowDown'), key('Enter')],
	'text, the picker searched for "lil", Enter': [...fontText, showFonts, type('lil'), key('Enter')],
	'a saved scene in the old fonts (Virgil, Helvetica, Cascadia), reloaded': [savedTexts([1, 2, 3]), reload],
	'rectangle drawn, Backspace deletes it': [tool('rectangle'), drag(300, 300, 450, 420), key('Backspace')],
	'rectangle drawn, Delete deletes it': [tool('rectangle'), drag(300, 300, 450, 420), key('Delete')],
	'two rectangles, the second deleted with Backspace': [tool('rectangle'), drag(300, 300, 450, 420), tool('rectangle'), drag(600, 300, 750, 420), key('Backspace')],
	'canvas right-click, Toggle grid from the context menu': [rightClick(700, 300), contextItem('gridMode')],
	'rectangle drawn, right-click on its edge, Duplicate': [tool('rectangle'), drag(300, 450, 500, 600), click(1000, 700), rightClick(300, 525), contextItem('duplicateSelection')],
	'rectangle drawn, right-click on its edge, Delete': [tool('rectangle'), drag(300, 450, 500, 600), rightClick(300, 525), contextItem('deleteSelectedElements')],
	'rectangle drawn, right-click on its edge, Escape': [tool('rectangle'), drag(300, 450, 500, 600), rightClick(300, 525), key('Escape')],
	'rectangle drawn, background picker, red, its darkest shade': [tool('rectangle'), drag(300, 450, 500, 600), (page) => page.click(`${PANEL} button[data-openpopup="elementBackground"]`), (page) => page.locator('.color-picker-content [data-testid="color-red"]:visible').first().click(), shade(4)],
	'rectangle drawn, stroke picker, blue, its lightest shade': [tool('rectangle'), drag(300, 450, 500, 600), (page) => page.click(`${PANEL} button[data-openpopup="elementStroke"]`), (page) => page.locator('.color-picker-content [data-testid="color-blue"]:visible').first().click(), shade(0)],
	'command palette, "rect" typed, Enter, a rectangle drawn': [key('ControlOrMeta+/'), type('rect'), key('Enter'), drag(400, 300, 640, 480)],
	'command palette, Dark mode clicked': [key('ControlOrMeta+/'), (page) => page.locator('.command-item').filter({ hasText: 'Dark mode' }).first().click()],
	'two texts, Find on canvas, "hel" typed': [tool('text'), click(500, 400), type('Hello world'), key('Escape'), tool('text'), click(500, 550), type('Say hello'), key('Escape'), menuItem('search-menu-button'), type('hel'), (page) => page.waitForTimeout(500)],
	'two texts, Find on canvas, "hel", the second result clicked': [tool('text'), click(500, 400), type('Hello world'), key('Escape'), tool('text'), click(500, 550), type('Say hello'), key('Escape'), menuItem('search-menu-button'), type('hel'), (page) => page.waitForTimeout(500), (page) => page.locator('.layer-ui__result-item').nth(1).click()],
	[`${PHONE}tap Rectangle, tap Diamond, a diamond by touch`]: [tap('[data-testid="toolbar-rectangle"]'), tap('.tool-popover-content [data-testid="toolbar-diamond"]'), touchDrag(240, 300, 370, 450)],
	[`${PHONE}tap Arrow, tap Line, a line by touch`]: [tap('[data-testid="toolbar-arrow"]'), tap('.tool-popover-content [data-testid="toolbar-line"]'), touchDrag(240, 350, 370, 420)],
	[`${PHONE}tap Rectangle, a rectangle, tap Selection, tap it`]: [tap('[data-testid="toolbar-rectangle"]'), touchDrag(240, 300, 370, 450), tap('[data-testid="toolbar-selection"]'), tapAt(240, 380)],
	[`${PHONE}More tools tapped open`]: [tap('[title="More tools"]')],
	[`${PHONE}More tools, Sticky note tapped, a note placed`]: [tap('[title="More tools"]'), tap('.dropdown-menu [data-testid="toolbar-stickynote"]'), tapAt(200, 400)],
	[`${PHONE}More tools, Frame tool tapped`]: [tap('[title="More tools"]'), tap('.dropdown-menu [data-testid="toolbar-frame"]')],
	[`${PHONE}More tools, closed by a tap on the canvas`]: [tap('[title="More tools"]'), tapAt(200, 250)],
	[`${PHONE}More tools, closed by Escape`]: [tap('[title="More tools"]'), key('Escape')],
	[`${PHONE}main menu, Help tapped`]: [tap('[data-testid="main-menu-trigger"]'), tap('[data-testid="help-menu-item"]')],
	[`${PHONE}main menu, closed by Escape`]: [tap('[data-testid="main-menu-trigger"]'), key('Escape')],
	[`${PHONE}tap Selection, the selection popover`]: [tap('[data-testid="toolbar-selection"]')],
	[`${PHONE}tap Draw, the freedraw popover`]: [tap('[data-testid="toolbar-freedraw"]')],
	[`${PHONE}a rectangle, its Background picker, red`]: [tap('[data-testid="toolbar-rectangle"]'), touchDrag(100, 350, 250, 500), tap('.compact-action-item [title="Background"], .compact-action-item [aria-label="Background"]'), tap('.properties-content [data-testid="color-red"]')],
	[`${PHONE}an arrow, its Arrow type popover`]: [tap('[data-testid="toolbar-arrow"]'), tap('.compact-action-item button[title="Arrow type"]')],
	[`${PHONE}a rectangle, its Stroke picker`]: [tap('[data-testid="toolbar-rectangle"]'), touchDrag(100, 350, 250, 500), tap('.compact-action-item button[title="Stroke"]')],
	'sticky note placed by a click, a label typed': [tool('stickynote'), click(600, 400), type('Hello note'), key('Escape')],
	'sticky note dragged to size, a label typed': [tool('stickynote'), drag(300, 200, 520, 380), type('Sized'), key('Escape')],
	'sticky note dragged with Shift, its size kept free': [tool('stickynote'), (page) => page.keyboard.down('Shift'), drag(300, 200, 700, 320), (page) => page.keyboard.up('Shift'), key('Escape')],
	'sticky note by key N, placed, its corner resized': [key('Escape'), key('n'), click(600, 400), key('Escape'), drag(725, 525, 800, 560)],
	'sticky note tool, pink from the panel, placed': [tool('stickynote'), (page) => page.click(`${PANEL} [title="#fcc2d7"]`), click(600, 400), key('Escape')],
	[`${AT_LOAD}rectangle chosen and drawn`]: [tool('rectangle'), drag(400, 300, 640, 480)],
	'two rectangles, settings kept for the second':[tool('rectangle'), pick('#e03131'), radio('stroke-width', 2), drag(300, 200, 500, 350), tool('rectangle'), drag(700, 300, 900, 500)],
};

async function canvases(page: Page): Promise<Record<string, Buffer>> {
	const urls = await page.evaluate(() => {
		const found = Object.fromEntries(['static', 'interactive'].map((kind) => [kind, document.querySelector<HTMLCanvasElement>(`canvas.excalidraw__canvas.${kind}`)!.toDataURL('image/png')]));
		const preview = document.querySelector<HTMLCanvasElement>('.ImageExportModal__preview__canvas canvas');
		return preview ? { ...found, preview: preview.toDataURL('image/png') } : found;
	});
	const shots: Record<string, Buffer> = Object.fromEntries(Object.entries(urls).map(([kind, url]) => [kind, Buffer.from(url.split(',')[1]!, 'base64')]));
	// The original draws its minimap in a worker (an OffscreenCanvas the page cannot read back): it is compared as it shows.
	const minimap = page.locator('.minimap').locator('visible=true').first();
	if (await minimap.count()) shots.minimap = await minimap.screenshot();
	return shots;
}

function differ(a: Buffer, b: Buffer): number {
	const [pa, pb] = [PNG.sync.read(a), PNG.sync.read(b)];
	if (pa.width !== pb.width || pa.height !== pb.height) return Number.POSITIVE_INFINITY;
	return pixelmatch(pa.data, pb.data, null, pa.width, pa.height, { threshold: 0.1 });
}

interface Checkpoint {
	readonly canvases: Record<string, Buffer>;
	readonly storage: string | null;
}
// ENGINE: the browser both sides run in (chromium, the default; firefox; webkit). The throttled loads need Chromium's CDP, so run only there.
const ENGINE = process.env.ENGINE ?? 'chromium';
const engine = { chromium, firefox, webkit }[ENGINE];
if (!engine) throw new Error(`ENGINE=${ENGINE}: not chromium, firefox or webkit`);
const browsers = new Map<string, Promise<Browser>>();
const browserFor = (side: string): Promise<Browser> => {
	if (!browsers.has(side)) browsers.set(side, engine.launch());
	return browsers.get(side)!;
};
async function run(side: string, name: string, url: string, steps: readonly Step[], phone: boolean, shot?: string): Promise<{ checkpoints: Checkpoint[]; missing: number; frames: string; files: { name: string; body: Buffer }[] }> {
	// Firefox has no mobile emulation (isMobile): its phone is the size and touch alone.
	const { isMobile, ...phoneContext } = PHONE_CONTEXT;
	const context = await (await browserFor(side)).newContext({ ...(phone ? (ENGINE === 'firefox' ? phoneContext : { ...phoneContext, isMobile }) : { viewport: SIZE, deviceScaleFactor: 1 }), acceptDownloads: true });
	// A browser lets a keypress write to the clipboard without asking; headless Chromium refuses unless granted, and then a cut copies
	// nothing and the paste reads whatever the machine's clipboard held. Write is granted on both sides; read stays refused, as a browser
	// asks the user before a page reads the clipboard (Firefox and WebKit have no such permission to grant).
	if (ENGINE === 'chromium') await context.grantPermissions(['clipboard-write'], { origin: new URL(url).origin });
	try {
		const page = await context.newPage();
		await page.addInitScript(FREEZE);
		await page.addInitScript(NO_FILE_SYSTEM_ACCESS);
		const atLoad = name.startsWith(AT_LOAD);
		const cdp = atLoad ? await context.newCDPSession(page) : undefined;
		if (cdp) {
			await cdp.send('Network.enable');
			await cdp.send('Network.emulateNetworkConditions', THROTTLE.network);
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE.cpu });
			await page.goto(url, { waitUntil: 'commit' });
			page.setDefaultTimeout(60000);
			// Painted, with its stylesheets: before them every copy of a control has a box, the phone's too.
			await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0, undefined, { polling: 50 });
		} else {
			await page.goto(url, { waitUntil: 'load' });
			await page.waitForSelector('canvas.excalidraw__canvas.interactive');
			await page.waitForTimeout(1500);
			page.setDefaultTimeout(3000);
		}
		await page.evaluate(FRAMES);
		let missing = 0;
		const checkpoints: Checkpoint[] = [];
		const checkpoint = async () => {
			await page.waitForTimeout(800);
			checkpoints.push({ canvases: await canvases(page), storage: await page.evaluate(() => localStorage.getItem('excalidraw')) });
		};
		for (const step of steps) {
			if (step === MARK) {
				await checkpoint();
				continue;
			}
			// A control the page does not show is counted, and the journey goes on as a visitor would.
			await step(page).catch(() => missing++);
			if (!cdp) await page.waitForTimeout(120);
		}
		if (cdp) {
			// Everything the load fetches has arrived and run before the canvases are read.
			await page.waitForLoadState('load');
			await page.waitForLoadState('networkidle');
			await page.waitForTimeout(3000);
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
		}
		await checkpoint();
		if (shot) await page.screenshot({ path: shot });
		const frames = (await page.evaluate(() => (window as unknown as { __frames: string[] }).__frames)).join(' -> ');
		return { checkpoints, missing, frames, files: downloads.get(page) ?? [] };
	} finally {
		await context.close();
	}
}

/** Downloaded files, one by one: a PNG by its pixels, a saved scene by its elements (ids and version counters aside), an SVG by its text with ids. */
function compareFiles(a: { name: string; body: Buffer }[], b: { name: string; body: Buffer }[]): string {
	if (!a.length && !b.length) return 'none';
	if (a.length !== b.length) return `differ (${a.length} downloaded -> ${b.length})`;
	const diffs = a.flatMap((x, i) => {
		const y = b[i]!;
		const ext = (n: string) => n.split('.').pop();
		if (ext(x.name) !== ext(y.name)) return [`${x.name} -> ${y.name}`];
		if (ext(x.name) === 'png') {
			const d = differ(x.body, y.body);
			return d === 0 ? [] : [`${x.name} ${d} px`];
		}
		if (ext(x.name) === 'excalidraw') {
			const parse = (body: Buffer) => JSON.parse(body.toString()) as { elements: Record<string, unknown>[] } & Record<string, unknown>;
			const [px, py] = [parse(x.body), parse(y.body)];
			const fields = storedFields(JSON.stringify(px.elements), JSON.stringify(py.elements));
			const keys = (o: Record<string, unknown>) => JSON.stringify(Object.keys(o).sort());
			return fields || keys(px) !== keys(py) ? [`${x.name} ${fields || `keys ${keys(px)} -> ${keys(py)}`}`] : [];
		}
		return x.body.equals(y.body) ? [] : [`${x.name} ${x.body.length} -> ${y.body.length} bytes`];
	});
	return diffs.length ? `differ (${diffs.join('; ')})` : 'same';
}

/** Element and group ids are random draws, so each is replaced by its order of first appearance wherever the elements name it. */
function canonicalIds(elements: Record<string, unknown>[]): Record<string, unknown>[] {
	const names = new Map<string, string>();
	const name = (id: unknown, kind: string) => typeof id === 'string' && !names.has(id) && names.set(id, `${kind}${names.size}`);
	for (const el of elements) {
		name(el.id, 'element');
		for (const group of (el.groupIds as string[] | undefined) ?? []) name(group, 'group');
	}
	const swap = (value: unknown): unknown => (typeof value === 'string' ? (names.get(value) ?? value) : Array.isArray(value) ? value.map(swap) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v)])) : value);
	return elements.map((el) => swap(el) as Record<string, unknown>);
}

/** The stored fields that differ, element by element: `field old->new`, or the element counts. */
function storedFields(a: string | null, b: string | null): string {
	const [xs, ys] = [a, b].map((s) => canonicalIds(JSON.parse(s ?? '[]') as Record<string, unknown>[]));
	if (xs!.length !== ys!.length) return `${xs!.length} elements -> ${ys!.length}`;
	return xs!.flatMap((x, i) => Object.keys({ ...x, ...ys![i] }).filter((k) => !['id', 'updated', 'version', 'versionNonce'].includes(k) && JSON.stringify(x[k]) !== JSON.stringify(ys![i]![k])).map((k) => `#${i} ${k} ${JSON.stringify(x[k])}->${JSON.stringify(ys![i]![k])}`)).join(', ');
}

// ONLY: a part of the journeys' names, `edits` for the edits of existing elements (each undone and redone), `files` for files out and in, or `inventory` for the original's inventory rows run from their data.
const only = process.env.ONLY;
const shots = process.env.SHOTS !== '0';
await mkdir(out, { recursive: true });
const rows: string[] = [];
let failed = 0;
// version and versionNonce count the engine's mutations and random draws on the way, not what the scene holds.
const strip = (s: string | null) => JSON.stringify(canonicalIds(JSON.parse(s ?? '[]') as Record<string, unknown>[]).map(({ id, updated, version, versionNonce, ...rest }) => rest));
/** One journey on both sides (at once, unless it uses the clipboard), compared at each checkpoint: its table row and log line. */
async function compare(name: string, steps: readonly Step[]): Promise<string> {
	const slug = name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
	const phone = name.startsWith(PHONE);
	const side = (which: 'original' | 'port') => () => run(which, name, which === 'original' ? oldUrl : newUrl, steps, phone, shots ? join(out, `${slug}-${which}.png`) : undefined);
	// The clipboard is the machine's: a journey that uses it runs its two sides one after the other, so neither pastes the other's copy.
	const [old, port] = usesClipboard([name, steps]) ? [await side('original')(), await side('port')()] : await Promise.all([side('original')(), side('port')()]);
	const marks = old.checkpoints.map((at, i) => {
		const other = port.checkpoints[i]!;
		const diffs = ['static', 'interactive', ...(at.canvases.minimap || other.canvases.minimap ? ['minimap'] : [])].map((kind) => (at.canvases[kind] && other.canvases[kind] ? differ(at.canvases[kind]!, other.canvases[kind]!) : Number.POSITIVE_INFINITY));
		const preview = at.canvases.preview || other.canvases.preview ? (at.canvases.preview && other.canvases.preview ? differ(at.canvases.preview, other.canvases.preview) : 'missing') : null;
		const stored = strip(at.storage) === strip(other.storage) ? 'same' : `differs (${storedFields(at.storage, other.storage)})`;
		return { diffs, preview, stored, at, other };
	});
	const frames = old.frames === port.frames ? 'same' : `differ (original: ${old.frames}; port: ${port.frames})`;
	const files = compareFiles(old.files, port.files);
	if (files !== 'same') failed++;
	if (marks.some(({ diffs, preview, stored }) => diffs.some((d) => d !== 0) || (preview !== null && preview !== 0) || stored !== 'same') || frames !== 'same') failed++;
	const missing = `${old.missing}/${port.missing}`;
	// With checkpoints, each column lists every checkpoint's value, separated by slashes.
	const column = (pick: (mark: (typeof marks)[number]) => string) => marks.map(pick).join(' / ');
	const staticCol = column(({ diffs }) => String(diffs[0]));
	const interactiveCol = column(({ diffs, preview }) => `${diffs[1]}${preview === null ? '' : `, export preview ${preview}`}`);
	const storedCol = column(({ stored }) => stored);
	const minimapCol = marks.some(({ diffs }) => diffs[2] !== undefined) ? `, minimap ${column(({ diffs }) => String(diffs[2]))}` : '';
	console.log(`${name}: static ${staticCol}, interactive ${interactiveCol}${minimapCol}, stored elements ${storedCol}, controls missing (original/port) ${missing}, frames ${frames}${files === 'none' ? '' : `, files ${files}`}`);
	for (const [i, { diffs, at, other }] of marks.entries()) {
		const suffix = marks.length > 1 ? `-${i}` : '';
		for (const [k, kind] of ['static', 'interactive'].entries()) {
			if (diffs[k] === 0 || !at.canvases[kind] || !other.canvases[kind]) continue;
			await writeFile(join(out, `${slug}${suffix}-${kind}-original.png`), at.canvases[kind]!);
			await writeFile(join(out, `${slug}${suffix}-${kind}-port.png`), other.canvases[kind]!);
		}
	}
	return `| ${name} | ${staticCol} | ${interactiveCol} | ${storedCol} | ${missing} | ${frames}${files === 'none' ? '' : `, files ${files}`} |`;
}
// ONLY_LIST: a file of journey names, one per line (a rerun of those that differed).
const onlyList = process.env.ONLY_LIST ? new Set(readFileSync(process.env.ONLY_LIST, 'utf8').split('\n').filter(Boolean)) : undefined;
const chosen = Object.entries(JOURNEYS).filter(([name]) => ENGINE === 'chromium' || !name.startsWith(AT_LOAD)).filter(([name]) => !onlyList || onlyList.has(name)).filter(([name]) => !only || (only === 'edits' ? name in UNDONE : only === 'files' ? name in FILES : only === 'inventory' ? name in INVENTORY : name.includes(only)));
// PARALLEL journeys run at once (each its two sides at once); the table keeps the journeys' order.
const parallel = Number(process.env.PARALLEL ?? 4);
const results = new Map<string, string>();
// The clipboard is the machine's: journeys that copy, cut or paste run one at a time, after the rest, as do the throttled loads.
const usesClipboard = ([name]: [string, unknown]) => /\b(cop|cut|paste|clipboard)/i.test(name) || name.startsWith(AT_LOAD);
for (const [batch, width] of [[chosen.filter((entry) => !usesClipboard(entry)), parallel], [chosen.filter(usesClipboard), 1]] as const) {
	let next = 0;
	await Promise.all(
		Array.from({ length: width }, async () => {
			while (next < batch.length) {
				const [name, steps] = batch[next++]!;
				results.set(name, await compare(name, steps));
			}
		}),
	);
}
rows.push(...chosen.flatMap(([name]) => results.get(name) ?? []));
for (const browser of browsers.values()) await (await browser).close();
console.log(`| Input | Static | Interactive | Stored elements (ids aside) | Controls missing (original/port) | Frames painted |\n| --- | --- | --- | --- | --- | --- |\n${rows.join('\n')}`);
process.exitCode = failed ? 1 : 0;
