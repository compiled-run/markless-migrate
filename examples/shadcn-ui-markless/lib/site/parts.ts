import type { Part } from '../parts/index.ts';
import { markSwitched, switchedFor, watchSystemTheme } from '../parts/next-themes.ts';
import { chooseTheme, THEME, toggleTheme } from './theme.ts';
import { configure } from '../parts/cmdk.ts';
import { clipboardFor, copiedLabelFor } from '../parts/reveal.ts';
import { closeContaining, toggle } from '../parts/radix/dialog.ts';
import { parseParams, previewValues, TYPESET_PARAMS_MESSAGE, updateSearch, type TypesetKey, type TypesetParams } from './typeset-params.ts';
import { show } from '../parts/base-ui/dialog.ts';
import { GET_CODE, isCreatePreview } from './create-messages.ts';
import { MARKLESS_ROUTER_RENDERED_EVENT } from '@markless/router';

// The site's own client components (components/*.tsx in the old app), on Markless: ModeSwitcher and the D shortcut of
// ThemeProvider, CopyButton and CodeBlockCommand's copy. Library behaviour comes from the ports in ../parts.

watchSystemTheme(THEME);

const isEditable = (t: EventTarget | null) => (t instanceof HTMLElement && t.isContentEditable) || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;

// @tabler/icons-react's IconCopy (lucide-react's Terminal) turned into IconCheck (lucide's Check) by its attributes (the
// svg is Markless's: no node is swapped).
const TABLER_CHECK = { class: 'tabler-icon tabler-icon-check ', d: 'M5 12l5 5l10 -10', points: '5 12 10 17 20 7' };
const LUCIDE_CHECK = { class: 'lucide lucide-check', d: 'M20 6 9 17l-5-5', points: '20 6 9 17 4 12' };
type Saved = { cls: string | null; shape: (string | null)[] };
const copied = new WeakMap<Element, { timer: number; saved: Saved; label: string | null }>();

// The check is drawn by the icon's first path, or its first polyline (lucide's Terminal has no path); the rest are hidden meanwhile.
const shapeOf = (svg: SVGElement) => svg.querySelector('path') ?? svg.querySelector('polyline');
const geometry = (el: Element) => (el.tagName === 'path' ? 'd' : 'points');
const savedOf = (svg: SVGElement): Saved => ({ cls: svg.getAttribute('class'), shape: [...svg.children].map((el) => el.getAttribute(geometry(el))) });

function setIcon(svg: SVGElement, saved: Saved, check: boolean): void {
	const shape = shapeOf(svg);
	const others = [...svg.children].filter((el) => el !== shape);
	if (check) {
		const icon = (saved.cls ?? '').includes('lucide') ? LUCIDE_CHECK : TABLER_CHECK;
		svg.setAttribute('class', icon.class);
		if (shape) shape.setAttribute(geometry(shape), shape.tagName === 'path' ? icon.d : icon.points);
		for (const el of others) el.setAttribute('display', 'none');
	} else {
		if (saved.cls === null) svg.removeAttribute('class');
		else svg.setAttribute('class', saved.cls);
		[...svg.children].forEach((el, i) => {
			const value = saved.shape[i];
			if (value) el.setAttribute(geometry(el), value);
		});
		for (const el of others) el.removeAttribute('display');
	}
}

function legacyCopy(value: string): boolean {
	const area = document.createElement('textarea');
	area.value = value;
	area.setAttribute('readonly', '');
	area.style.position = 'fixed';
	area.style.opacity = '0';
	area.style.pointerEvents = 'none';
	// Outside <body>, the page Markless renders: the textarea is gone again within this call, and focus goes back.
	const had = document.activeElement instanceof HTMLElement ? document.activeElement : null;
	document.documentElement.appendChild(area);
	area.focus();
	area.select();
	area.setSelectionRange(0, value.length);
	let ok = false;
	try {
		ok = document.execCommand('copy');
	} catch {}
	document.documentElement.removeChild(area);
	had?.focus({ preventScroll: true });
	return ok;
}

async function copy(value: string | Promise<string>): Promise<boolean> {
	// Text still loading is written as a ClipboardItem of its promise, which keeps the click's user activation.
	if (typeof value !== 'string') {
		if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
			try {
				await navigator.clipboard.write([new ClipboardItem({ 'text/plain': value.then((t) => new Blob([t], { type: 'text/plain' })) })]);
				return true;
			} catch {}
		}
		value = await value;
	}
	if (!value) return false;
	if (navigator.clipboard?.writeText) {
		try {
			await navigator.clipboard.writeText(value);
			return true;
		} catch {
			return legacyCopy(value);
		}
	}
	return legacyCopy(value);
}

// The copied value is the code the button sits on: the visible block's text, as the old page passed it in.
function valueFor(button: Element): string {
	const scope = button.parentElement;
	const code = [...(scope?.querySelectorAll('pre') ?? [])].find((pre) => !pre.closest('[hidden]')) ?? scope?.querySelector('code');
	return code?.textContent ?? '';
}

// registry/bases/*/ui/code-block.tsx's CodeBlockCopyButton: aria-label "Copied" and data-copied while it shows the check.
function showCopied(button: HTMLElement, label?: string): void {
	const svg = button.querySelector('svg');
	if (!svg) return;
	const was = copied.get(button);
	if (was) clearTimeout(was.timer);
	const saved = was?.saved ?? savedOf(svg);
	setIcon(svg, saved, true);
	const codeBlock = button.dataset.slot === 'code-block-copy-button';
	const marks = button.hasAttribute('data-copied') || codeBlock;
	if (marks) button.setAttribute('data-copied', 'true');
	// A control whose label follows the copy (CodeBlockCopyButton, a message's Copy action): the one the old page showed.
	const own = was?.label ?? button.getAttribute('aria-label');
	const shown = label ?? (codeBlock ? 'Copied' : undefined);
	if (shown !== undefined) button.setAttribute('aria-label', shown);
	const timer = window.setTimeout(() => {
		setIcon(svg, saved, false);
		if (codeBlock) button.removeAttribute('data-copied');
		else if (marks) button.setAttribute('data-copied', 'false');
		if (shown !== undefined && own !== null) button.setAttribute('aria-label', own);
		copied.delete(button);
	}, 2000);
	copied.set(button, { timer, saved, label: own });
}

const modeSwitcher: Part = {
	click(target, event) {
		const button = target.closest('button');
		// The ModeToggle demo's button opens a menu of themes: its menu part answers it.
		if (!button || button.hasAttribute('aria-haspopup') || button.querySelector('.sr-only')?.textContent !== 'Toggle theme') return false;
		if (!switchedFor(event)) toggleTheme();
		return true;
	},
	shortcut(target, event) {
		if ((event.key !== 'd' && event.key !== 'D') || event.metaKey || event.ctrlKey || event.altKey || isEditable(target)) return;
		event.preventDefault();
		if (switchedFor(event)) return;
		toggleTheme();
		markSwitched(event);
	},
};

// The ModeToggle demo (examples/mode-toggle.tsx): each item of the menu its "Toggle theme" button opens calls setTheme
// with its name. Unclaimed, so the menu part still closes the menu.
const THEME_ITEMS: Readonly<Record<string, string>> = { Light: 'light', Dark: 'dark', System: 'system' };
const themeMenu: Part = {
	click(target) {
		const item = target.closest('[role="menuitem"]');
		const menu = item?.closest('[role="menu"]');
		const trigger = menu && document.getElementById(menu.getAttribute('aria-labelledby') ?? '');
		const theme = THEME_ITEMS[item?.textContent?.trim() ?? ''];
		if (theme && trigger?.querySelector('.sr-only')?.textContent === 'Toggle theme') chooseTheme(theme);
		return false;
	},
};

// An element's text written into its own text node, in place: Markless's nodes stay where it rendered them.
function writeText(el: Element, text: string): void {
	const runs = [...el.childNodes].filter((n): n is Text => n.nodeType === Node.TEXT_NODE);
	runs.forEach((t, i) => (t.data = i === 0 ? text : ''));
}

// registry/new-york-v4/examples/form-next-demo.tsx: the description's onChange shows its length as "n/100 characters".
const lengthCounter: Part = {
	input(target) {
		if (!(target instanceof HTMLTextAreaElement)) return false;
		const counter = [...(target.closest('[data-slot="input-group"]')?.querySelectorAll('span') ?? [])].find((s) => /^\d+\/\d+ characters$/.test(s.textContent ?? ''));
		if (counter) writeText(counter, counter.textContent!.replace(/^\d+/, String(target.value.length)));
		return false;
	},
};

// app/(app)/examples/rtl/components/appearance-settings.tsx: a controlled GPU count from 1 to 99. A typed value in range is
// taken, anything else put back; the buttons beside it step it by one, each disabled at its end.
const GPU_MIN = 1;
const GPU_MAX = 99;
const gpuInput = (el: Element | null): HTMLInputElement | null => el?.closest('[data-slot="button-group"]')?.querySelector<HTMLInputElement>('#rtl-gpu-count') ?? null;
const gpuShown = new WeakMap<HTMLInputElement, number>();
function showGpu(input: HTMLInputElement, n: number): void {
	gpuShown.set(input, n);
	if (input.value !== String(n)) input.value = String(n);
	const [minus, plus] = [...input.parentElement!.querySelectorAll('button')];
	if (minus) minus.disabled = n <= GPU_MIN;
	if (plus) plus.disabled = n >= GPU_MAX;
}
const gpuCount: Part = {
	input(target) {
		if (!(target instanceof HTMLInputElement) || target.id !== 'rtl-gpu-count') return false;
		const n = parseInt(target.value, 10);
		showGpu(target, !Number.isNaN(n) && n >= GPU_MIN && n <= GPU_MAX ? n : (gpuShown.get(target) ?? parseInt(target.defaultValue, 10)));
		return true;
	},
	click(target) {
		const button = target.closest('button');
		const input = gpuInput(button);
		if (!button || !input) return false;
		const [minus] = [...input.parentElement!.querySelectorAll('button')];
		const now = gpuShown.get(input) ?? parseInt(input.value, 10);
		showGpu(input, Math.max(GPU_MIN, Math.min(GPU_MAX, now + (button === minus ? -1 : 1))));
		return true;
	},
};

// examples/radix/drawer-demo.tsx and drawer-rtl.tsx: the daily goal steps by 10 between 200 and 400, each button disabled
// at its end. The buttons are told by their Minus and Plus icons (the RTL demo translates their labels), and the goal is
// written with goal.toLocaleString(locale) in the preview's language (Arabic-Indic digits in Arabic, ar-EG).
const STEP_ICONS: Readonly<Record<string, number>> = { 'lucide-minus': -10, 'lucide-plus': 10 };
const stepOf = (button: Element): number | undefined => {
	const icon = button.querySelector('svg');
	for (const c of icon?.classList ?? []) if (c in STEP_ICONS) return STEP_ICONS[c];
	return { Decrease: -10, Increase: 10 }[button.querySelector('.sr-only')?.textContent ?? ''];
};
const GOAL_LOCALES: Readonly<Record<string, string>> = { ar: 'ar-EG', he: 'he-IL' };
// A number written with toLocaleString(locale): each of its digits read by the digit that locale writes.
function readLocaleNumber(text: string, locale: string): number | undefined {
	const format = new Intl.NumberFormat(locale);
	const digits = new Map(Array.from({ length: 10 }, (_, d) => [format.format(d), String(d)] as const));
	let out = '';
	for (const ch of text.trim()) {
		const d = digits.get(ch) ?? (ch >= '0' && ch <= '9' ? ch : undefined);
		if (d === undefined) return undefined;
		out += d;
	}
	return out ? Number(out) : undefined;
}
const drawerGoal: Part = {
	click(target) {
		const button = target.closest('[data-slot="drawer-content"] button');
		const step = button ? stepOf(button) : undefined;
		if (!button || step === undefined) return false;
		const row = button.parentElement!;
		// The RTL preview marks the example and the layers it opens with its language (rtlPreview); drawer-rtl.tsx's table names the locale.
		const locale = GOAL_LOCALES[button.closest('[data-lang]')?.getAttribute('data-lang') ?? ''] ?? 'en-US';
		const shown = [...row.querySelectorAll('div')].find((d) => !d.querySelector('div') && readLocaleNumber(d.textContent ?? '', locale) !== undefined);
		const now = shown && readLocaleNumber(shown.textContent ?? '', locale);
		if (!shown || now === undefined) return false;
		const goal = Math.max(200, Math.min(400, now + step));
		writeText(shown, goal.toLocaleString(locale));
		for (const b of row.querySelectorAll<HTMLButtonElement>(':scope > button')) b.disabled = (stepOf(b) === -10 && goal <= 200) || (stepOf(b) === 10 && goal >= 400);
		return true;
	},
};

const copyButton: Part = {
	click(target) {
		const button = target.closest<HTMLElement>('[data-slot="copy-button"]');
		if (!button) return false;
		void copy(valueFor(button)).then((ok) => ok && showCopied(button));
		return true;
	},
};

// components/docs-sidebar.tsx: the sidebar's scroll position is kept per path in sessionStorage, saved once it is shown
// (after lib/docs-sidebar-scroll.ts's inline script has restored it), on every scroll, and after each page swap.
const SIDEBAR_SCROLL_KEY = 'docs-sidebar-scroll';
function saveScroll(container: Element): void {
	try {
		sessionStorage.setItem(SIDEBAR_SCROLL_KEY, JSON.stringify({ pathname: location.pathname, scrollTop: container.scrollTop }));
	} catch {}
}
function readScroll(): { pathname: string; scrollTop: number } | null {
	try {
		return JSON.parse(sessionStorage.getItem(SIDEBAR_SCROLL_KEY) ?? '');
	} catch {
		return null;
	}
}
// The longest route wins, as section links also match by prefix; equal routes keep the item nearest the list's centre.
function activeItem(container: Element): Element | null {
	let active: Element | null = null;
	let activePathLength = -1;
	let activeDistance = Infinity;
	const containerCenter = container.getBoundingClientRect().top + container.clientHeight / 2;
	for (const item of container.querySelectorAll('[data-active="true"]')) {
		const href = item.getAttribute('href') ?? item.querySelector('a[href]')?.getAttribute('href');
		const pathLength = href?.length ?? 0;
		const rect = item.getBoundingClientRect();
		const distance = Math.abs(rect.top + rect.height / 2 - containerCenter);
		if (pathLength > activePathLength || (pathLength === activePathLength && distance < activeDistance)) {
			active = item;
			activePathLength = pathLength;
			activeDistance = distance;
		}
	}
	return active;
}
// DocsSidebar's layout effect on [pathname]: the path's kept position, else the active item centred when out of view; then saved.
function followPath(container: Element): void {
	const kept = readScroll();
	if (kept?.pathname === location.pathname) container.scrollTop = kept.scrollTop;
	else {
		const active = activeItem(container);
		if (active) {
			const containerRect = container.getBoundingClientRect();
			const activeRect = active.getBoundingClientRect();
			if (activeRect.top < containerRect.top || activeRect.bottom > containerRect.bottom) container.scrollTop += activeRect.top - containerRect.top - (container.clientHeight - activeRect.height) / 2;
		}
	}
	saveScroll(container);
}
let sidebarPath = location.pathname;
document.addEventListener(MARKLESS_ROUTER_RENDERED_EVENT, () => {
	if (location.pathname === sidebarPath) return;
	sidebarPath = location.pathname;
	for (const container of document.querySelectorAll('[data-docs-sidebar-content]')) followPath(container);
});
const docsSidebar: Part = {
	mount(el) {
		if (!el.hasAttribute('data-docs-sidebar-content')) return;
		saveScroll(el);
		el.addEventListener('scroll', () => saveScroll(el), { passive: true });
	},
};

// components/docs-copy-page.tsx: Copy Page writes the page's raw MDX (captured from the old page as what the button
// copies) and shows IconCheck for useCopyToClipboard's 2 s; CodeBlockCopyButton (registry/bases/*/ui/code-block.tsx) alike.
const copyPage: Part = {
	click(target) {
		const button = target.closest<HTMLElement>('button');
		const text = button ? clipboardFor(button) : undefined;
		if (!button || text === undefined) return false;
		void copy(text).then((ok) => ok && showCopied(button, copiedLabelFor(button)));
		return true;
	},
};

// components/component-preview-tabs.tsx: View Code sets isMobileCodeVisible, which its code block carries as an attribute.
const viewCode: Part = {
	click(target) {
		const code = target.closest('[data-mm-replace]')?.closest<HTMLElement>('[data-slot="code"][data-mobile-code-visible]');
		if (!code) return false;
		code.setAttribute('data-mobile-code-visible', 'true');
		return true;
	},
};

// components/code-collapsible-wrapper.tsx: a Radix Collapsible (on Markless state) whose two triggers read
// {isOpened ? "Collapse" : "Expand"}; the labels follow the root's data-state.
const labelled = new WeakSet<Element>();
function syncLabels(root: Element): void {
	const open = root.getAttribute('data-state') === 'open';
	const content = root.querySelector(':scope > [data-slot="collapsible-content"]');
	for (const el of root.querySelectorAll('button, [data-slot="collapsible-trigger"]')) {
		if (content?.contains(el)) continue;
		for (const n of el.childNodes) if (n instanceof Text && /^(Expand|Collapse)$/.test(n.data.trim())) n.data = n.data.replace(/Expand|Collapse/, open ? 'Collapse' : 'Expand');
	}
}
const codeCollapsibleWrapper: Part = {
	click(target) {
		const root = target.closest('[data-slot="collapsible-trigger"]')?.closest('[data-slot="collapsible"]');
		if (!root || !root.querySelector(':scope > [data-slot="collapsible-content"] > figure')) return false;
		if (!labelled.has(root)) {
			labelled.add(root);
			new MutationObserver(() => syncLabels(root)).observe(root, { attributes: true, attributeFilter: ['data-state'] });
		}
		syncLabels(root);
		return false;
	},
};

// components/block-viewer.tsx's Refresh Preview: setIframeKey mounts the block's frame afresh, which loads its page again.
const refreshPreview: Part = {
	click(target) {
		const frame = target.closest('button[title="Refresh Preview"]')?.closest('[data-view]')?.querySelector('iframe');
		if (!frame) return false;
		frame.src = frame.src;
		return true;
	},
};

// components/component-preview-tabs.tsx's RTL preview: a LanguageProvider (Arabic first) around the example, whose
// language selector sets the preview's dir and data-lang and the example's text from its translations table
// (examples/<base>/*-rtl.tsx, extracted into rtl-translations.json by scripts/rtl-translations.ts). The example is told
// by its text: the table whose Arabic strings the preview shows. Each node's first text is kept, so every language is
// written from it: the table's strings, the direction and data-lang of what was marked Arabic.
type RtlTable = Record<string, { readonly dir: 'ltr' | 'rtl'; readonly locale?: string; readonly values: Record<string, string>; readonly place?: readonly (readonly [string, string])[] }>;
const LANGUAGES: Record<string, string> = { English: 'en', 'Arabic (العربية)': 'ar', 'Hebrew (עברית)': 'he' };
let rtlTables: Promise<Record<string, RtlTable>> | undefined;
const loadTables = () => (rtlTables ??= import('./rtl-translations.json').then((m) => (m as unknown as { default: Record<string, RtlTable> }).default));
const firstText = new WeakMap<Node, string>();
// What was last written on a text: a text that reads otherwise was written since by the page (a count), and is read again.
const written = new WeakMap<Node, string>();
const firstAttrs = new WeakMap<Element, Record<string, string | null>>();
const PLACED = ['data-side', 'data-align', 'data-mm-side', 'data-mm-align', 'data-mm-placement'] as const;
const RTL_ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'dir', 'data-lang', ...PLACED] as const;
const rtlTableOf = new WeakMap<Element, RtlTable | null>();
const firstPlaced = new WeakSet<Element>();

function previewParts(preview: Element): Element[] {
	// What the example opens is in the layers its controls name (a dialog, a menu, a submenu a menu opens), each keyed by
	// the control's id, aria-controls or capture key.
	const parts = [preview];
	const layers = [...document.querySelectorAll('[data-mm-layer]')];
	for (let i = 0; i < parts.length; i++) {
		const keys = new Set([...parts[i]!.querySelectorAll('[id], [aria-controls], [data-mm-key]')].flatMap((e) => [e.id, e.getAttribute('aria-controls'), e.getAttribute('data-mm-key')].filter((k): k is string => Boolean(k))));
		for (const layer of layers) if (!parts.includes(layer) && keys.has(layer.getAttribute('data-mm-layer') ?? '')) parts.push(layer);
	}
	return parts;
}

function textNodes(root: Element): Text[] {
	const out: Text[] = [];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
	return out;
}

function chooseTable(tables: Record<string, RtlTable>, parts: readonly Element[]): RtlTable | undefined {
	const shown = new Set(parts.flatMap((p) => textNodes(p).map((t) => (firstText.get(t) ?? t.data).trim())).filter(Boolean));
	// The libraries' examples share their strings: a tie goes to the page's own library's (its place props differ).
	const library = /^\/docs\/components\/(radix|base|aria)\//.exec(location.pathname)?.[1];
	let best: RtlTable | undefined;
	let score = 0;
	for (const [name, table] of Object.entries(tables)) {
		const values = Object.values(table.ar?.values ?? {});
		const hits = values.filter((v) => shown.has(v.trim())).length * 2 + (name.startsWith(`${library}/`) ? 1 : 0);
		if (hits > 1 && hits > score) [best, score] = [table, hits];
	}
	return best;
}

function writeLanguage(preview: Element, table: RtlTable | undefined, language: string): void {
	const parts = previewParts(preview);
	const target = table?.[language];
	const dir = target?.dir ?? (language === 'en' ? 'ltr' : 'rtl');
	const from = new Map<string, string>(Object.entries(table?.ar?.values ?? {}).map(([key, v]) => [v.trim(), target?.values[key] ?? v]));
	// A string the example writes beside numbers ("{n} من {m} صف(وف) محدد."): each of the table's strings standing as words, longest first.
	const words = [...from.keys()].filter(Boolean).sort((a, b) => b.length - a.length);
	const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const inside = words.length ? new RegExp(`(^|\\s)(${words.map(escape).join('|')})(?=\\s|$)`, 'gu') : undefined;
	// Numbers the example formats in its locale (useTranslation's formatNumber): Arabic-Indic digits in Arabic only.
	const digits = (text: string) => (language === 'ar' ? text : text.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\u066b/g, '.').replace(/\u066c/g, ','));
	const translate = (text: string) => {
		const key = text.trim();
		const whole = from.get(key);
		if (whole !== undefined) return text.replace(key, whole);
		return digits(inside ? text.replace(inside, (_, space: string, word: string) => space + (from.get(word) ?? word)) : text);
	};
	// Where the example places its popups by direction (side, align, React Aria's placement): the attribute the part that
	// opens it reads, from its value as captured in Arabic to this language's. React Aria's is captured physical.
	const physical = (v: string, d: string) => v.replace(/\bstart\b/, d === 'rtl' ? 'right' : 'left').replace(/\bend\b/, d === 'rtl' ? 'left' : 'right');
	const placed = new Map<string, Map<string, string>>();
	(table?.ar?.place ?? []).forEach(([prop, was], i) => {
		const now = target?.place?.[i]?.[1];
		if (now === undefined) return;
		// What the source asked for (data-mm-side, data-mm-align) and where it went as captured are both read.
		const [names, a, b] = prop === 'placement' ? [['data-mm-placement'], physical(was, 'rtl'), physical(now, dir)] : [[`data-${prop}`, `data-mm-${prop}`], was, now];
		if (a !== b) for (const name of names) (placed.get(name) ?? placed.set(name, new Map()).get(name)!).set(a, b);
	});
	for (const part of parts) {
		for (const node of textNodes(part)) {
			if (!firstText.has(node) || (written.has(node) && written.get(node) !== node.data)) firstText.set(node, node.data);
			const next = translate(firstText.get(node)!);
			if (node.data !== next) node.data = next;
			written.set(node, next);
		}
		for (const el of [part, ...part.querySelectorAll('*')]) {
			const first = firstAttrs.get(el) ?? Object.fromEntries(RTL_ATTRS.map((a) => [a, el.getAttribute(a)]));
			firstAttrs.set(el, first);
			for (const name of ['placeholder', 'aria-label', 'title', 'alt'] as const) if (first[name] !== null) el.setAttribute(name, translate(first[name]!));
			if (first.dir === 'rtl') el.setAttribute('dir', dir);
			if (part !== preview)
				for (const name of PLACED) {
					const was = first[name];
					if (was == null || !placed.has(name) && !firstPlaced.has(el)) continue;
					const to = placed.get(name)?.get(was) ?? was;
					if (el.getAttribute(name) !== to) el.setAttribute(name, to);
					firstPlaced.add(el);
				}
			if (first['data-lang'] === 'ar') {
				if (dir === 'rtl') el.setAttribute('data-lang', language);
				else el.removeAttribute('data-lang');
			}
		}
	}
}

// The language each preview shows other than its first; what the page renders in its parts later (a layer opened, a
// count changed) is written in that language too.
const shownLanguage = new Map<Element, string>();
let rewriting = false;
const rewrite = new MutationObserver(() => {
	if (rewriting) return;
	rewriting = true;
	queueMicrotask(() => {
		rewriting = false;
		void loadTables().then(() => {
			for (const [preview, language] of shownLanguage) if (preview.isConnected) writeLanguage(preview, rtlTableOf.get(preview) ?? undefined, language);
			rewrite.takeRecords();
		});
	});
});

const watchedSelectors = new WeakSet<Element>();
function watchLanguage(selector: Element): void {
	if (watchedSelectors.has(selector)) return;
	watchedSelectors.add(selector);
	const preview = selector.closest('[data-slot="component-preview"]')?.querySelector(':scope > [data-slot="preview"]');
	const label = selector.querySelector('[data-slot="select-value"]');
	if (!preview || !label) return;
	let shown = 'ar';
	new MutationObserver(() => {
		const language = LANGUAGES[(label.textContent ?? '').trim()];
		if (!language || language === shown) return;
		shown = language;
		void loadTables().then((tables) => {
			if (!rtlTableOf.has(preview)) rtlTableOf.set(preview, chooseTable(tables, previewParts(preview)) ?? null);
			writeLanguage(preview, rtlTableOf.get(preview) ?? undefined, language);
			if (language === 'ar') shownLanguage.delete(preview);
			else if (!shownLanguage.size) {
				shownLanguage.set(preview, language);
				rewrite.observe(document.body, { childList: true, characterData: true, subtree: true });
			} else shownLanguage.set(preview, language);
			rewrite.takeRecords();
		});
	}).observe(label, { childList: true, characterData: true, subtree: true });
}
const rtlWatch = (target: Element): boolean => {
	const selector = target.closest('[data-slot="component-preview"]')?.querySelector('[data-name="language-selector"]');
	if (selector) watchLanguage(selector);
	return false;
};
const rtlPreview: Part = { pointerdown: rtlWatch, focusin: rtlWatch, keydown: rtlWatch };

// components/docs-toc.tsx's useActiveItem: the heading crossing the top fifth of the viewport marks its link active.
// components/docs-toc.tsx's useActiveItem: an IntersectionObserver per page over its headings, starting with no item
// active. A page shown in place (or by Back) keeps the list where both pages have one, so the list is synced again then.
const observers = new Map<Element, IntersectionObserver>();
const observedLinks = new WeakSet<Element>();
function syncToc(list: Element): void {
	observers.get(list)?.disconnect();
	const links = [...list.querySelectorAll<HTMLAnchorElement>(':scope > a[data-depth][href^="#"]')];
	for (const link of links) observedLinks.add(link);
	for (const link of links) link.setAttribute('data-active', 'false');
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				for (const link of links) link.setAttribute('data-active', String(link.getAttribute('href') === `#${entry.target.id}`));
			}
		},
		{ rootMargin: '0% 0% -80% 0%' },
	);
	for (const link of links) {
		const heading = document.getElementById(decodeURIComponent(link.getAttribute('href')!.slice(1)));
		if (heading) observer.observe(heading);
	}
	observers.set(list, observer);
}
function syncTocs(): void {
	for (const list of [...observers.keys()]) {
		if (!list.isConnected) {
			observers.get(list)!.disconnect();
			observers.delete(list);
		} else syncToc(list);
	}
}
const navigation = (globalThis as { navigation?: EventTarget }).navigation;
navigation?.addEventListener('navigatesuccess', syncTocs);
addEventListener('popstate', () => queueMicrotask(syncTocs));
const docsToc: Part = {
	mount(el) {
		const list = el.parentElement;
		if (!list || !(el instanceof HTMLAnchorElement) || !el.getAttribute('href')?.startsWith('#')) return;
		// A link the list's observer has not seen is a page shown in place or by Back: the list follows that page now.
		if (!observers.has(list) || !observedLinks.has(el)) syncToc(list);
	},
};

// components/command-menu.tsx: the docs search palette's Command filter (the value and keywords containing the search),
// each item's keywords as CommandMenuItem passes them, and runCommand closing the dialog before the item's action; ⌘K
// and / toggle it. The demos' Commands keep cmdk's command-score.
const groupOf = (item: HTMLElement) => item.closest('[cmdk-group]')?.querySelector('[cmdk-group-heading]')?.textContent ?? '';
configure({
	applies: (root) => root.querySelector('[cmdk-input]')?.getAttribute('placeholder') === 'Search documentation...',
	filter: (value, search, keywords) => (`${value} ${keywords.join(' ')}`.toLowerCase().includes(search.toLowerCase()) ? 1 : 0),
	keywords: (item) => {
		const value = item.getAttribute('data-value') ?? '';
		const text = (item.textContent ?? '').trim();
		const group = groupOf(item);
		if (group === 'Pages') return ['nav', 'navigation', text.toLowerCase()];
		if (group === 'Styles') return ['style', 'preset', text];
		if (group === 'Blocks') return ['block', value, text];
		if (group === 'Search Results') return [text];
		if (value.startsWith('bg-') || /^\w+-\d+$/.test(value)) return ['color', value];
		// a docs page: a component page is drawn with the dashed circle and takes "component"
		return item.querySelector('.rounded-full.border-dashed') ? ['component'] : [];
	},
	beforeChoose: (item) => closeContaining(item),
});
const commandMenu: Part = {
	keydown(target, event) {
		if (!((event.key === 'k' && (event.metaKey || event.ctrlKey)) || event.key === '/') || isEditable(target)) return false;
		const trigger = document.querySelector<HTMLElement>('[data-slot="dialog-trigger"][aria-controls]');
		if (!trigger) return false;
		event.preventDefault();
		toggle(trigger);
		return true;
	},
};

// hooks/use-config.ts: CodeBlockCommand's package manager and CodeTabs' installation type are one jotai atom kept in
// localStorage "config": choosing a tab in one such list chooses it in every list of the page, and is kept.
const CONFIG_KEY = 'config';
const CONFIG_DEFAULT = { style: 'new-york-v4', packageManager: 'pnpm', installationType: 'cli' };
const SHARED: Readonly<Record<string, readonly string[]>> = { packageManager: ['pnpm', 'npm', 'yarn', 'bun'], installationType: ['cli', 'manual'] };
const synthetic = new WeakSet<Event>();
const tabValue = (tab: Element) => /-content-(.+)$/.exec(tab.getAttribute('aria-controls') ?? '')?.[1];
function sharedKey(list: Element): string | undefined {
	const values = [...list.querySelectorAll('[role="tab"]')].map(tabValue);
	return Object.keys(SHARED).find((k) => values.length > 0 && values.every((v) => v && SHARED[k]!.includes(v)));
}
function readConfig(): Record<string, string> {
	try {
		return { ...CONFIG_DEFAULT, ...(JSON.parse(localStorage.getItem(CONFIG_KEY) ?? '{}') as Record<string, string>) };
	} catch {
		return { ...CONFIG_DEFAULT };
	}
}
// Each list's own tab state is Markless's: another list is switched by the press its trigger handles.
function chooseEverywhere(key: string, value: string): void {
	for (const list of document.querySelectorAll('[role="tablist"]')) {
		if (sharedKey(list) !== key) continue;
		const tab = [...list.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => tabValue(t) === value);
		if (!tab || tab.getAttribute('aria-selected') === 'true') continue;
		const press = new MouseEvent('mousedown', { bubbles: true, button: 0 });
		synthetic.add(press);
		tab.dispatchEvent(press);
	}
}
function choose(target: Element, event: Event): boolean {
	if (synthetic.has(event)) return false;
	const tab = target.closest('[role="tab"]');
	const list = tab?.closest('[role="tablist"]');
	const key = list && sharedKey(list);
	const value = tab && tabValue(tab);
	// Radix Tabs call onValueChange only for a tab not already chosen: the atom, and localStorage, are left alone.
	if (!key || !value || tab.getAttribute('aria-selected') === 'true') return false;
	queueMicrotask(() => {
		chooseEverywhere(key, value);
		const config = readConfig();
		if (config[key] === value && localStorage.getItem(CONFIG_KEY) !== null) return;
		localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...config, [key]: value }));
	});
	return false;
}
const sharedTabs: Part = {
	pointerdown(target, event) {
		return event.button === 0 ? choose(target, event) : false;
	},
	keydown(target, event) {
		return event.key === 'Enter' || event.key === ' ' ? choose(target, event) : false;
	},
	// Radix Tabs activate the tab focus moves to (the arrows).
	focusin(target, event) {
		return choose(target, event);
	},
	// Once a docs page shows (its sidebar mounts), the kept choices apply to every list (a mount per tab would give
	// each tab a visibility handler).
	mount(el) {
		if (!el.hasAttribute('data-docs-sidebar-content') || localStorage.getItem(CONFIG_KEY) === null) return;
		const config = readConfig();
		for (const key of Object.keys(SHARED)) if (config[key]) chooseEverywhere(key, config[key]!);
	},
};

// The original's lists read one atom kept across pages; an in-place swap resets each list's own state, kept node or new.
document.addEventListener(MARKLESS_ROUTER_RENDERED_EVENT, () => {
	if (localStorage.getItem(CONFIG_KEY) === null) return;
	const config = readConfig();
	for (const key of Object.keys(SHARED)) if (config[key]) chooseEverywhere(key, config[key]!);
});

// components/chart-iframe.tsx: a chart's frame is opacity-0 until its onLoad, then opacity-100 (the capture holds either).
const frameLoaded = (frame: HTMLIFrameElement): boolean | undefined => {
	const doc = frame.contentDocument;
	return doc ? doc.URL !== 'about:blank' && doc.readyState === 'complete' : undefined;
};
const showFrame = (frame: HTMLIFrameElement, shown: boolean) => frame.classList.replace(shown ? 'opacity-0' : 'opacity-100', shown ? 'opacity-100' : 'opacity-0');
const chartFrame: Part = {
	mount(el) {
		if (!(el instanceof HTMLIFrameElement) || !el.classList.contains('transition-opacity') || !(el.classList.contains('opacity-0') || el.classList.contains('opacity-100'))) return;
		el.addEventListener('load', () => showFrame(el, true));
		const loaded = frameLoaded(el);
		if (loaded) showFrame(el, true);
		else if (loaded === false) {
			// The old frame starts transparent: one captured shown goes there without fading out.
			el.style.transition = 'none';
			showFrame(el, false);
			void getComputedStyle(el).opacity;
			el.style.removeProperty('transition');
		}
	},
};

// registry/*/ui/sidebar.tsx's SidebarProvider: ⌘B or Ctrl+B toggles the sidebar, as its trigger does.
const sidebarShortcut: Part = {
	keydown(_target, event) {
		if (event.key !== 'b' || !(event.metaKey || event.ctrlKey)) return false;
		const trigger = document.querySelector<HTMLElement>('[data-slot="sidebar-trigger"]');
		if (!trigger) return false;
		event.preventDefault();
		trigger.click();
		return true;
	},
};

// examples/*/carousel-api.tsx: "Slide {current} of {count}" under the carousel, from the Embla api's select event (the
// carousel port dispatches carouselselect on the carousel).
document.addEventListener('carouselselect', (event) => {
	const { index, count } = (event as CustomEvent<{ index: number; count: number }>).detail;
	const caption = (event.target as Element).nextElementSibling;
	if (!caption || !/^Slide \d+ of \d+$/.test((caption.textContent ?? '').trim())) return;
	const texts = [...caption.childNodes].filter((n): n is Text => n.nodeType === Node.TEXT_NODE);
	texts.forEach((t, i) => (t.data = i === 0 ? `Slide ${index + 1} of ${count}` : ''));
});

// app/(view)/preview/font-variables.tsx: the preview layout's wrapper, whose classes are the preview fonts' next/font
// variables, puts them on <html> too, where the pages' CSS variables read them.
const previewFontVariables: Part = {
	idle() {
		for (const el of document.body.children) {
			const names = [...el.classList];
			if (names.length && names.every((n) => /^[a-z0-9_]+-module__[\w-]+__variable$/.test(n))) document.documentElement.classList.add(...names);
		}
	},
};

// app/(view)/preview/typeset: the specimen /typeset shows in its iframe. TypesetPreviewProvider puts the params (its URL's,
// then each the parent posts) on <html> as CSS variables; forward-scripts.tsx's scripts, which the converted page serves
// in its head, hand R, ⇧R, D and the undo keys to the parent.
const isTypesetPreview = () => document.querySelector('.preview-params > .typeset, .preview-params > div > .typeset') !== null;
function applyPreview(params: TypesetParams): void {
	const style = document.documentElement.style;
	for (const [name, value] of Object.entries(previewValues(params))) {
		if (value) style.setProperty(name, value);
		else style.removeProperty(name);
	}
}
const typesetPreview: Part = {
	idle() {
		if (!isTypesetPreview()) return;
		applyPreview(parseParams(location.search));
		window.addEventListener('message', (event) => {
			const data = event.data as { type?: unknown; data?: Partial<Record<TypesetKey, string>> } | null;
			if (data?.type !== TYPESET_PARAMS_MESSAGE || !data.data) return;
			const search = updateSearch(location.search, data.data);
			if (search !== location.search) history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`);
			applyPreview(parseParams(search));
		});
	},
};

// app/(view)/preview/[base]/[name]: the page /create shows in its iframe. DesignSystemProvider applies the params (its
// URL's, then each the designer posts), loaded on that page alone; the beforeInteractive scripts (ActionMenuScript,
// OpenPresetScript, RandomizeScript, HistoryScript, DarkModeScript), which the converted page serves in its head, forward
// its keys to the designer.
const designSystemPreview: Part = {
	idle() {
		if (isCreatePreview(location.pathname)) void import('./create-preview.ts').then((m) => m.startPreview());
	},
};

// components/designer-actions.tsx: the site header's ProjectForm on /create, the same Get Code dialog as the designer's.
const designerGetCode: Part = {
	click(target) {
		const button = target.closest('header [data-slot="dialog-trigger"]');
		if (!button || button.textContent?.trim() !== 'Get Code' || !document.querySelector(`[data-mm-layer="${GET_CODE}"]`)) return false;
		show(GET_CODE);
		return true;
	},
};

// app/(app)/(create)/components/welcome-dialog.tsx: onOpenChange(false), however the dialog closes, keeps its dismissal in
// localStorage, so a later visit does not open it. The page keeps it as the declared state create-welcome-dismissed
// (lib/site/states.json), set once the dialog's exit has played.
const WELCOME_TITLE = 'Build your own shadcn/ui';
document.addEventListener('mmclose', (event) => {
	const popup = event.target as Element;
	if (popup.querySelector?.('[data-slot="dialog-title"]')?.textContent?.trim() !== WELCOME_TITLE) return;
	const done = () => document.querySelector('[data-slot="layout"]')?.dispatchEvent(new CustomEvent('mmstate', { bubbles: true, detail: { name: 'create-welcome-dismissed', on: true } }));
	const portal = popup.closest('[data-base-ui-portal]') ?? popup;
	requestAnimationFrame(() => void Promise.all(portal.getAnimations({ subtree: true }).map((a) => a.finished)).then(done, done));
});

// The /colors swatches, on use-colors.ts's localStorage "colors" config (the copy check stays: timeout 0).
const COLORS = 'colors';
const FORMATS = ['className', 'hex', 'rgb', 'hsl', 'oklch', 'var'];
type ColorsConfig = { format: string; lastCopied: string };
function readColors(): ColorsConfig {
	try {
		return { format: 'hsl', lastCopied: '', ...(JSON.parse(localStorage.getItem(COLORS) ?? '{}') as Partial<ColorsConfig>) };
	} catch {
		return { format: 'hsl', lastCopied: '' };
	}
}
function colorOf(el: Element): Record<string, string> {
	try {
		return JSON.parse(el.getAttribute('data-mm-color') ?? '{}') as Record<string, string>;
	} catch {
		return {};
	}
}
function writeColors(config: ColorsConfig): void {
	localStorage.setItem(COLORS, JSON.stringify(config));
	for (const trigger of document.querySelectorAll('[data-slot="select-trigger"]')) {
		const shown = trigger.textContent?.startsWith('Format:') ? trigger.querySelector('.font-mono') : null;
		const text = shown && [...shown.childNodes].find((n): n is Text => n.nodeType === Node.TEXT_NODE);
		if (text) text.data = config.format;
	}
	for (const swatch of document.querySelectorAll('button[data-mm-color]')) swatch.setAttribute('data-last-copied', String(colorOf(swatch)[config.format] === config.lastCopied));
}
const checked = new WeakSet<Element>();
export function copyColor(target: Element): string {
	const swatch = target.closest('button[data-mm-color]');
	if (!swatch) return '';
	const config = readColors();
	const value = colorOf(swatch)[config.format] ?? '';
	void copy(value).then((ok) => {
		const svg = swatch.querySelector('svg');
		if (!ok || !svg || checked.has(svg)) return;
		checked.add(svg);
		setIcon(svg, savedOf(svg), true);
		svg.setAttribute('class', 'lucide lucide-check group-hover:opacity-100 group-data-[last-copied=true]:opacity-100');
	});
	writeColors({ ...config, lastCopied: value });
	return value;
}
document.addEventListener('mmchoose', (event) => {
	if (!(event.target as Element).closest?.('[data-slot="select-trigger"]')?.textContent?.includes('Format:')) return;
	const text = String((event as CustomEvent<string>).detail ?? '');
	const format = [...FORMATS].sort((a, b) => b.length - a.length).find((f) => text.startsWith(f));
	if (format) writeColors({ ...readColors(), format });
});
const colors: Part = {
	idle() {
		if (document.querySelector('button[data-mm-color]')) writeColors(readColors());
	},
};

export const SITE_PARTS: readonly Part[] = [commandMenu, modeSwitcher, themeMenu, lengthCounter, gpuCount, drawerGoal, copyPage, copyButton, viewCode, codeCollapsibleWrapper, refreshPreview, rtlPreview, docsSidebar, docsToc, sidebarShortcut, sharedTabs, chartFrame, previewFontVariables, typesetPreview, designSystemPreview, designerGetCode, colors];
