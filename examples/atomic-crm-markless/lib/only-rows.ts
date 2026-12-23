// A list's rows without the page around them: the browser asks for the list's own address with this header (lib/list-ahead.ts), and
// the server cuts them out of the page it has drawn (middleware/request.ts). (As a component of their own, for a page that holds
// nothing else, the compiler refuses the rows: they hold lists and checkboxes. 0.25.0)
// Functions only, as in lib/build.ts.
export const rowsHeader = (): string => 'x-atomic-only-rows';
/** What of a list's page they are: an attribute, on one element each. */
export const regions = (): string[] => ['data-list-rows', 'data-pagination'];

/** The elements with these attributes, of well-formed markup as the server writes it. */
export const cutRegions = (html: string): string => regions().map((name) => cut(html, name)[0] ?? '').join('');
/** What the board asks ahead of its deals (pages/deals/ahead/[ids].tsrx). */
export const cutDeals = (html: string): string => cut(html, 'data-deal-ahead', true).join('');
/** What is seen of a page under the app's bars. */
export function cutMain(html: string): string {
	const from = html.indexOf('<main ');
	return from < 0 ? '' : html.slice(from, html.indexOf('</main>', from) + 7);
}
/** Where that is asked for, of some pages together, named in `of` (middleware/request.ts): the router knows only addresses of pages. */
export const shownPath = (): string => '/_markless/fragment/contacts';

function cut(html: string, name: string, all = false): string[] {
	const out: string[] = [];
	const start = new RegExp(`<([a-z]+)(?=[^>]*\\s${name}[=\\s>])[^>]*>`, 'g');
	for (let found = start.exec(html); found; found = all ? start.exec(html) : null) {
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
