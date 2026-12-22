// Postgres's `ts_rank` (src/backend/utils/adt/tsrank.c, default weights, no normalization) for the original's search
// documents: a name weighted A, the rest D, every word of the query a prefix, all of them asked for. Computed here so
// that both databases list the same rows first. A document is its words in order (server/search.ts), as
// `to_tsvector('simple', …)` reads them.
const A = 1;
const D = Math.fround(0.1);
const MAX_POSITIONS = 256;
const MAX_POSITION = 16383;
const PI2_6 = Math.fround(1.64493406685);
const f = Math.fround;

interface Entry {
	readonly word: string;
	/** Where the word stands, and its weight there. */
	readonly at: { pos: number; weight: number }[];
}

function entries(name: string, text: string): Entry[] {
	const first = name.split(' ').filter(Boolean).length;
	const found = new Map<string, Entry>();
	text.split(' ')
		.filter(Boolean)
		.forEach((word, i) => {
			const entry = found.get(word) ?? { word, at: [] };
			found.set(word, entry);
			const pos = Math.min(i + 1, MAX_POSITION);
			if (entry.at.length < MAX_POSITIONS && entry.at.at(-1)?.pos !== pos) entry.at.push({ pos, weight: i < first ? A : D });
		});
	return [...found.values()].sort((a, b) => (a.word < b.word ? -1 : a.word > b.word ? 1 : 0));
}

const distance = (d: number) => (d > 100 ? 1e-30 : f(1 / (1.005 + 0.05 * Math.exp(f(d) / 1.5 - 2))));

/** calc_rank_or: one word asked for. */
function rankOne(doc: readonly Entry[], prefix: string): number {
	let rank = 0;
	for (const entry of doc) {
		if (!entry.word.startsWith(prefix)) continue;
		let sum = 0;
		let best = -1;
		let bestAt = 0;
		entry.at.forEach(({ weight }, j) => {
			sum = f(sum + weight / ((j + 1) * (j + 1)));
			if (weight > best) [best, bestAt] = [weight, j];
		});
		rank = f(rank + (best + sum - best / ((bestAt + 1) * (bestAt + 1))) / PI2_6);
	}
	return rank;
}

/** calc_rank_and: several, the nearer to each other the better. */
function rankAll(doc: readonly Entry[], prefixes: readonly string[]): number {
	let rank = -1;
	const seen: (Entry['at'] | undefined)[] = [];
	prefixes.forEach((prefix, i) => {
		for (const entry of doc) {
			if (!entry.word.startsWith(prefix)) continue;
			seen[i] = entry.at;
			for (let k = 0; k < i; k++)
				for (const a of entry.at)
					for (const b of seen[k] ?? []) {
						const d = Math.abs(a.pos - b.pos);
						if (!d) continue;
						const w = f(Math.sqrt(f(f(a.weight * b.weight) * distance(d))));
						rank = rank < 0 ? w : f(1 - f(f(1 - rank) * f(1 - w)));
					}
		}
	});
	return rank < 0 ? 1e-20 : rank;
}

/** `name` and `text` are the words of the name, and of the whole row starting with the name. */
export function textRank(name: string, text: string, words: readonly string[]): number {
	const asked = [...new Set(words)].sort();
	const doc = entries(name, text);
	return asked.length < 2 ? rankOne(doc, asked[0] ?? '') : rankAll(doc, asked);
}
