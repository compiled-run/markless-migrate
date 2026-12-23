import type { Cell } from './grid.ts';
import { nameOf } from './names.ts';
import type { Section } from './section.ts';

/** A visitor's face; a press opens the visit over the page it is on. */
export function faceCell({ path, query }: Pick<Section, 'path' | 'query'>, session: string): Partial<Cell> {
	const { session: _open, ...kept } = query;
	return { face: session, href: `${path}?${new URLSearchParams({ ...(kept as Record<string, string>), session })}` };
}

/** A country, browser, system or device with its picture (the original's TypeIcon). */
export function typeCell(
	type: 'browser' | 'country' | 'device' | 'os',
	value: string,
	text = nameOf(value, type),
): Partial<Cell> {
	const known = value && value.toLowerCase() !== 'unknown';
	const file =
		type === 'browser' && value === 'browser' ? 'unknown' : (value ?? '').replace(/[ ./]/g, '-').toLowerCase();
	return { text, icon: known ? `/images/${type}/${file}.png` : '', glyph: known ? '' : 'help' };
}
