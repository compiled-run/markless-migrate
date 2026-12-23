import { database } from './db.ts';

type Words = { title: string; ogTitle: string; description: string };
export type Head = Words & { image: string; width: number; height: number };
const SITE = {
	title: 'NextFaster',
	ogTitle: 'NextFaster',
	description: 'A performant site built with Next.js',
};

/** The original's metadata of each page: a category has a title of its own; a shelf and a product only one for link previews. */
export async function headFor(url: URL): Promise<Head> {
	const words = await wordsFor(url.pathname);
	// A page with a card of its own has a title of its own for it.
	if (words.ogTitle === words.title)
		return { ...words, image: url.origin + '/opengraph-image.png', width: 1568, height: 788 };
	const image = url.origin + '/api/preview?of=' + encodeURIComponent(url.pathname);
	return { ...words, image, width: 1200, height: 630 };
}

async function wordsFor(pathname: string): Promise<Words> {
	const parts = pathname
		.split('/')
		.filter(Boolean)
		.map((part) => {
			try {
				return decodeURIComponent(part);
			} catch {
				return part;
			}
		});
	if (pathname === '/order')
		return { ...SITE, title: 'Order | NextFaster', ogTitle: 'Order | NextFaster' };
	if (pathname === '/order-history')
		return {
			...SITE,
			title: 'Order History | NextFaster',
			ogTitle: 'Order History | NextFaster',
		};
	if (parts[0] !== 'products') return SITE;
	const db = await database();
	if (parts.length === 2) {
		const rows = await db.all<{ name: string; shelf: string | null }>(
			'SELECT k.name, s.name AS shelf FROM categories k LEFT JOIN subcollections s ON s.category_slug = k.slug WHERE k.slug = $1 ORDER BY s.id',
			[parts[1]!],
		);
		if (!rows[0]) return SITE;
		const { name } = rows[0];
		const examples = rows
			.slice(0, 2)
			.map((row) => row.shelf)
			.join(', ')
			.toLowerCase();
		return {
			title: `${name} | NextFaster`,
			ogTitle: name,
			description: `Choose from our selection of ${name.toLowerCase()}, including ${examples}${rows.length > 1 ? ',' : ''} and more. In stock and ready to ship.`,
		};
	}
	// A shelf and a product keep the title of their category's layout.
	const [category] = await db.all<{ name: string }>(
		'SELECT name FROM categories WHERE slug = $1',
		[parts[1]!],
	);
	const site = category ? { ...SITE, title: `${category.name} | NextFaster` } : SITE;
	if (parts.length === 3) {
		const [shelf] = await db.all<{ name: string; count: number | string }>(
			'SELECT b.name, (SELECT count(*) FROM products p WHERE p.subcategory_slug = b.slug) AS count FROM subcategories b WHERE b.slug = $1',
			[parts[2]!],
		);
		if (!shelf) return site;
		const count = Number(shelf.count);
		return {
			...site,
			ogTitle: shelf.name,
			description: count
				? `Choose from over ${count - 1} products in ${shelf.name}. In stock and ready to ship.`
				: SITE.description,
		};
	}
	if (parts.length === 4) {
		const [product] = await db.all<{ name: string; description: string }>(
			'SELECT name, description FROM products WHERE slug = $1',
			[parts[3]!],
		);
		if (product) return { ...site, ogTitle: product.name, description: product.description };
	}
	return site;
}
