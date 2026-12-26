// Parts of a page without the page around them, cut out of it by the server once it is drawn (middleware/request.ts).
// Functions only, as in lib/build.ts.
/** The browser asks for deals ahead of their dialogs with this header (lib/deal-ahead.ts). */
export const rowsHeader = (): string => 'x-atomic-only-rows';

/** What the board asks ahead of its deals (pages/deals/ahead/[ids].tsui). */
export const cutDeals = (html: string): string => cut(html, 'data-deal-ahead').join('');
/** What is seen of a page under the app's bars. */
export function cutMain(html: string): string {
	const from = html.indexOf('<main ');
	return from < 0 ? '' : html.slice(from, html.indexOf('</main>', from) + 7);
}
/** Where that is asked for, of some pages together, named in `of` (middleware/request.ts): the router knows only addresses of pages. */
export const shownPath = (): string => '/_markless/fragment/contacts';

/** The elements with this attribute, of well-formed markup as the server writes it. */
function cut(html: string, name: string): string[] {
	const out: string[] = [];
	const start = new RegExp(`<([a-z]+)(?=[^>]*\\s${name}[=\\s>])[^>]*>`, 'g');
	for (let found = start.exec(html); found; found = start.exec(html)) {
		const tag = found[1]!;
		const tags = new RegExp(`<(/?)${tag}(?=[\\s>])`, 'g');
		tags.lastIndex = start.lastIndex;
		for (let depth = 1, next = tags.exec(html); next; next = tags.exec(html))
			if ((depth += next[1] ? -1 : 1) === 0) {
				out.push(html.slice(found.index, next.index) + `</${tag}>`);
				start.lastIndex = next.index;
				break;
			}
	}
	return out;
}
