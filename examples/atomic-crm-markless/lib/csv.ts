// CSV as jsonexport 3.2.0 writes it with its defaults, which ra-core's exporter uses: a column per field in order of
// first appearance, an object's fields as `field.key`, an array of plain values as one `a;b` cell. The library itself
// cannot go to the browser with Markless (it reaches Node's streams; LOG M25); scripts/csv-check.mjs compares the two.
import type { Row } from './data.ts';

function* cells(value: unknown, path: string): Generator<[string, string]> {
	if (Array.isArray(value)) {
		if (value.length) yield [path, value.map((v) => v ?? '').join(';')];
	} else if (value !== null && typeof value === 'object') {
		for (const [key, inner] of Object.entries(value)) yield* cells(inner, path ? `${path}.${key}` : key);
	} else yield [path, value === undefined || value === null ? '' : String(value)];
}

const escape = (text: string) => (/[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

export function toCsv(records: readonly Row[]): string {
	const columns = new Map<string, number>();
	const rows = records.map((record) => {
		const row: string[] = [];
		for (const [path, text] of cells(record, '')) {
			if (!columns.has(path)) columns.set(path, columns.size);
			row[columns.get(path)!] = escape(text);
		}
		// A row ends at the columns known when it was written, as the library's do.
		return Array.from({ length: columns.size }, (_, i) => row[i] ?? '').join(',');
	});
	return [[...columns.keys()].join(','), ...rows].join('\n');
}
