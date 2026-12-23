// The journeys: what each page must show, and what is pressed. Names are read from the made-up catalogue, never from a page.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DATA } from './config.mjs';

const rows = (name) => readFileSync(path.join(DATA, 'catalogue', `${name}.tsv`), 'utf8').trim().split('\n').map((line) => line.split('\t'));
const shelfOf = new Map(rows('subcollections').map(([id, , category]) => [id, category]));
const products = new Map();
let count = 0;
for (const [slug, name, , , shelf] of rows('products')) {
	count++;
	if (!products.has(shelf)) products.set(shelf, []);
	products.get(shelf).push({ slug, name });
}
for (const list of products.values()) list.sort((a, b) => (a.slug < b.slug ? -1 : 1));
const names = [...products.values()].flat().map((product) => product.name).sort();
const categories = new Map();
for (const [slug, , shelf] of rows('subcategories')) {
	const category = shelfOf.get(shelf);
	if (!categories.has(category)) categories.set(category, []);
	categories.get(category).push(slug);
}
// Every shelf of these categories holds 40 products.
const usual = [...categories].filter(([, shelves]) => shelves.every((slug) => products.get(slug)?.length === 40));

const home = { path: '/', selector: 'main div', text: `Explore ${count.toLocaleString('en-US')} products` };

/** `n` changes from sample to sample, so no single page decides a number; every version gets the same n. */
export function journey(name, n) {
	const [category, shelves] = usual[(n * 17 + 3) % usual.length];
	const shelf = [...shelves].slice(0, 6)[n % 6];
	const product = products.get(shelf)[n % 9];
	const categoryStep = { path: `/products/${category}`, selector: 'main h1', text: `${shelves.length * 40} Products` };
	const shelfStep = { href: `/products/${category}/${shelf}`, path: `/products/${category}/${shelf}`, selector: 'main h1', text: '40 Products' };
	const productStep = { href: `${shelfStep.path}/${product.slug}`, path: `${shelfStep.path}/${product.slug}`, selector: 'main h1', text: product.name };
	const adding = { button: 'Add to cart' };
	switch (name) {
		case 'first-home': return { steps: [home] };
		case 'first-shelf': return { steps: [shelfStep] };
		case 'first-product': return { steps: [productStep] };
		case 'browse': return { steps: [categoryStep, shelfStep, productStep] };
		case 'search': {
			const letter = 'abcdefgh'[n % 8];
			return { steps: [productStep, { type: letter, selector: 'header a span', text: null, starts: letter }] };
		}
		case 'add': return { steps: [productStep, { ...adding, selector: 'main form p', text: 'Item added to cart' }] };
		case 'count': return { steps: [productStep, { ...adding, selector: 'header .rounded-full', text: '1' }] };
		case 'order': return { cart: product.slug, steps: [productStep, { href: '/order', path: '/order', selector: 'main h2', text: product.name }] };
	}
	throw new Error(`no journey ${name}`);
}
/** Opened once before measuring, so no sample pays for a cold server. */
export const warmPages = (reps) => [...new Set(['/', '/order', ...Array.from({ length: reps }, (_, n) => journey('browse', n).steps.map((step) => step.path)).flat()])];
export { names };
