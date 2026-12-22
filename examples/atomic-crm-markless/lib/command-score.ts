// How cmdk ranks the items of a searchable list: its `command-score` (cmdk 1.x, MIT, © Paco Coursey), so a list the
// original filters in the browser has the same items in the same order here. 0 is no match.
const CONTINUE = 1;
const SPACE_JUMP = 0.9;
const WORD_JUMP = 0.8;
const CHARACTER_JUMP = 0.17;
const TRANSPOSED = 0.1;
const SKIPPED = 0.999;
const CASE = 0.9999;
const NOT_COMPLETE = 0.99;
const GAP = /[\\/_+.#"@[({&]/;
const GAPS = /[\\/_+.#"@[({&]/g;
const SPACE = /[\s-]/;
const SPACES = /[\s-]/g;
const lower = (text: string) => text.toLowerCase().replace(SPACES, ' ');

function score(text: string, search: string, lowText: string, lowSearch: string, at: number, i: number, known: Map<string, number>): number {
	if (i === search.length) return at === text.length ? CONTINUE : NOT_COMPLETE;
	const key = `${at},${i}`;
	const before = known.get(key);
	if (before !== undefined) return before;
	const char = lowSearch.charAt(i);
	let best = 0;
	for (let c = lowText.indexOf(char, at); c >= 0; c = lowText.indexOf(char, c + 1)) {
		let s = score(text, search, lowText, lowSearch, c + 1, i + 1, known);
		if (s > best) {
			if (c === at) s *= CONTINUE;
			else if (GAP.test(text.charAt(c - 1))) {
				s *= WORD_JUMP;
				const gaps = text.slice(at, c - 1).match(GAPS);
				if (gaps && at > 0) s *= SKIPPED ** gaps.length;
			} else if (SPACE.test(text.charAt(c - 1))) {
				s *= SPACE_JUMP;
				const spaces = text.slice(at, c - 1).match(SPACES);
				if (spaces && at > 0) s *= SKIPPED ** spaces.length;
			} else {
				s *= CHARACTER_JUMP;
				if (at > 0) s *= SKIPPED ** (c - at);
			}
			if (text.charAt(c) !== search.charAt(i)) s *= CASE;
		}
		if ((s < TRANSPOSED && lowText.charAt(c - 1) === lowSearch.charAt(i + 1)) || (lowSearch.charAt(i + 1) === lowSearch.charAt(i) && lowText.charAt(c - 1) !== lowSearch.charAt(i))) {
			const swapped = score(text, search, lowText, lowSearch, c + 1, i + 2, known);
			if (swapped * TRANSPOSED > s) s = swapped * TRANSPOSED;
		}
		if (s > best) best = s;
	}
	known.set(key, best);
	return best;
}

export const commandScore = (value: string, search: string, keywords: readonly string[] = []): number => {
	const text = keywords.length ? `${value} ${keywords.join(' ')}` : value;
	return score(text, search, lower(text), lower(search), 0, 0, new Map());
};

/** The items that match, best first, those alike in their own order. */
export const ranked = <T>(items: readonly T[], search: string, read: (item: T) => { value: string; keywords: string[] }): T[] =>
	search
		? items
				.map((item) => ({ item, s: commandScore(read(item).value, search, read(item).keywords) }))
				.filter((x) => x.s > 0)
				.sort((a, b) => b.s - a.s)
				.map((x) => x.item)
		: [...items];
