import { HINTS } from './hints.ts';
import { diffLines, lineTemplates } from './noise.ts';
import type { Failure } from './types.ts';

export const MAX_SHORTCUTS = 16;

export interface Declared {
	readonly text: string;
	readonly keys: readonly string[];
	readonly where: string;
	readonly how: 'aria-keyshortcuts' | 'kbd';
	readonly inLayer?: string;
}

export interface Pressed {
	readonly from: string;
	readonly url: string;
	readonly added: readonly string[];
	readonly removed: readonly string[];
	readonly failed?: string;
}

export interface ShortcutsRow {
	readonly declared: readonly Declared[];
	readonly unread: readonly string[];
	readonly pressed: readonly { readonly shortcut: Declared; readonly olds: readonly Pressed[]; readonly next?: Pressed }[];
}

export interface ShortcutsSummary {
	readonly declared: number;
	readonly unread: number;
	readonly pressed: number;
	readonly compared: number;
	readonly differs: number;
	readonly notCompared: readonly string[];
}

const MODIFIERS: Record<string, string> = { '⌘': 'ControlOrMeta', cmd: 'ControlOrMeta', command: 'ControlOrMeta', meta: 'ControlOrMeta', '⌃': 'ControlOrMeta', ctrl: 'ControlOrMeta', control: 'ControlOrMeta', ctl: 'ControlOrMeta', '⇧': 'Shift', shift: 'Shift', '⌥': 'Alt', alt: 'Alt', option: 'Alt', opt: 'Alt' };
const KEYS: Record<string, string> = { enter: 'Enter', return: 'Enter', '↵': 'Enter', '⏎': 'Enter', '↩': 'Enter', esc: 'Escape', escape: 'Escape', tab: 'Tab', '⇥': 'Tab', backspace: 'Backspace', '⌫': 'Backspace', delete: 'Delete', del: 'Delete', '⌦': 'Delete', space: 'Space', spacebar: 'Space', '␣': 'Space', up: 'ArrowUp', arrowup: 'ArrowUp', '↑': 'ArrowUp', down: 'ArrowDown', arrowdown: 'ArrowDown', '↓': 'ArrowDown', left: 'ArrowLeft', arrowleft: 'ArrowLeft', '←': 'ArrowLeft', right: 'ArrowRight', arrowright: 'ArrowRight', '→': 'ArrowRight', pageup: 'PageUp', pgup: 'PageUp', pagedown: 'PageDown', pgdn: 'PageDown', home: 'Home', end: 'End' };

const keyOf = (token: string): string | undefined => {
	const t = token.toLowerCase();
	if (KEYS[t]) return KEYS[t];
	if (/^f([1-9]|1[0-2])$/.test(t)) return t.toUpperCase();
	return [...token].length === 1 ? token : undefined;
};

const tokens = (text: string): string[] => text.split(/\s+/).flatMap((word) => {
	const out: string[] = [];
	let rest = word;
	while ([...rest].length > 1 && '⌘⇧⌥⌃'.includes([...rest][0]!)) {
		out.push([...rest][0]!);
		rest = [...rest].slice(1).join('');
	}
	return rest ? [...out, rest] : out;
});

export function shortcutKeys(parts: readonly string[], joined: 'combo' | 'any'): string[] | undefined {
	const words = parts.flatMap((p) => (p.length > 1 && p.includes('+') ? p.split('+').filter(Boolean) : tokens(p)));
	if (!words.length) return undefined;
	const mods = new Set<string>();
	const keys: string[] = [];
	for (const w of words) {
		const mod = MODIFIERS[w.toLowerCase()];
		if (mod && !keys.length) mods.add(mod);
		else {
			const k = keyOf(w);
			if (!k) return undefined;
			keys.push(k);
		}
	}
	if (!keys.length) return undefined;
	if (keys.length > 1) return mods.size || joined === 'combo' ? undefined : keys.map((k) => (/^[A-Z]$/.test(k) ? k.toLowerCase() : k));
	const key = keys[0]!;
	const letter = key.length === 1 && key.toLowerCase() !== key.toUpperCase();
	return [[...['ControlOrMeta', 'Alt', 'Shift'].filter((m) => mods.has(m)), letter ? (mods.has('Shift') ? key.toUpperCase() : key.toLowerCase()) : key].join('+')];
}

export const describeShortcut = (s: Declared) => `${s.keys.join(' then ')} (${s.how === 'kbd' ? `"${s.text}" in kbd` : `aria-keyshortcuts="${s.text}"`} on ${s.where}${s.inLayer ? `, in what ${s.inLayer} opens` : ''})`;

const answered = (p: Pressed) => p.url !== p.from || p.added.length + p.removed.length > 0;
const effect = (p: Pressed) => (p.url !== p.from ? `goes to ${p.url}` : p.added.length || p.removed.length ? [...p.added.slice(0, 3).map((l) => `+ ${l}`), ...p.removed.slice(0, 3).map((l) => `- ${l}`)].join(' | ') : 'nothing changes');

export function judgeShortcuts(route: string, row: ShortcutsRow): { failures: Failure[]; shortcuts: ShortcutsSummary } {
	const failures: Failure[] = [];
	const notCompared: string[] = [];
	let compared = 0;
	for (const { shortcut, olds, next } of row.pressed) {
		const what = describeShortcut(shortcut);
		const [a, b] = olds;
		if (!a || !b || a.failed || b.failed) {
			notCompared.push(`${what}: the old page could not be pressed: ${a?.failed ?? b?.failed ?? 'run fewer than twice'}`);
			continue;
		}
		if (!answered(a)) {
			notCompared.push(`${what}: the old page does nothing at load`);
			continue;
		}
		const twice = (field: 'added' | 'removed') => diffLines(lineTemplates(a[field], b[field]), b[field]);
		if (a.url !== b.url || [twice('added'), twice('removed')].some((d) => d.missing.length + d.unexpected.length + d.changed.length)) {
			notCompared.push(`${what}: two old runs end differently`);
			continue;
		}
		compared++;
		const base = { route, dimension: 'behaviour' as const, check: `press ${what}`, expected: `old: ${effect(a)}`, hint: HINTS.declaredShortcut };
		if (!next || next.failed) {
			failures.push({ ...base, actual: `new: it could not be pressed: ${next?.failed ?? 'not run'}` });
			continue;
		}
		if (!answered(next)) {
			failures.push({ ...base, actual: 'new: nothing happens' });
			continue;
		}
		const moved = (u: string, from: string) => (u === from ? '' : new URL(u).pathname + new URL(u).search);
		const differs = (field: 'added' | 'removed') => {
			const d = diffLines(lineTemplates(a[field], b[field]), next[field]);
			return d.missing.length + d.unexpected.length + d.changed.length > 0;
		};
		if (moved(a.url, a.from) !== moved(next.url, next.from) || differs('added') || differs('removed')) failures.push({ ...base, actual: `new: ${effect(next)}` });
	}
	return { failures, shortcuts: { declared: row.declared.length, unread: row.unread.length, pressed: row.pressed.length, compared, differs: failures.length, notCompared } };
}
