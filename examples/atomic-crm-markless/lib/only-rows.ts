// A list's rows without the page around them: the browser asks for the list's own address with this header (lib/list-ahead.ts), and
// the server cuts them out of the page it has drawn (middleware/request.ts). (As a component of their own, for a page that holds
// nothing else, the compiler refuses the rows: they hold lists and checkboxes. 0.25.0)
// Functions only, as in lib/build.ts.
export const rowsHeader = (): string => 'x-atomic-only-rows';
/** What of a list's page they are: an attribute, on one element each. */
export const regions = (): string[] => ['data-list-rows', 'data-pagination'];

/** The elements with these attributes, of well-formed markup as the server writes it. */
export function cutRegions(html: string): string {
	return regions().map((name) => {
		const found = new RegExp(`<([a-z]+)(?=[^>]*\\s${name}[=\\s>])[^>]*>`).exec(html);
		if (!found) return '';
		const tag = found[1]!;
		const tags = new RegExp(`<(/?)${tag}(?=[\\s>])`, 'g');
		tags.lastIndex = found.index + found[0].length;
		for (let depth = 1, next = tags.exec(html); next; next = tags.exec(html)) if ((depth += next[1] ? -1 : 1) === 0) return html.slice(found.index, next.index) + `</${tag}>`;
		return '';
	}).join('');
}
