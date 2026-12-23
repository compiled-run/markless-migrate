import { LRUCache } from 'lru-cache';
import { database } from './db.ts';

// What each page shows and nothing more: everything returned here is written into a page everyone gets.
export type Collection = { slug: string; name: string };
export type Category = { slug: string; name: string; image_url: string | null };
export type CollectionWithCategories = Collection & { categories: Category[] };
export type Subcategory = { slug: string; name: string; image_url: string | null };
export type CategoryPage = {
	name: string;
	products: number;
	subcollections: { id: number; name: string; subcategories: Subcategory[] }[];
};
export type ProductCard = {
	slug: string;
	name: string;
	description: string;
	image_url: string | null;
};
export type Product = ProductCard & { price: string };
export type Found = { slug: string; name: string; image_url: string | null; href: string };

export async function listCollections(): Promise<Collection[]> {
	const db = await database();
	return db.all('SELECT slug, name FROM collections ORDER BY name');
}

type CollectionRow = {
	slug: string;
	name: string;
	category_slug: string | null;
	category_name: string;
	image_url: string | null;
};

function withCategories(rows: CollectionRow[]): CollectionWithCategories[] {
	const found = new Map<string, CollectionWithCategories>();
	for (const row of rows) {
		const collection = found.get(row.slug) ?? {
			slug: row.slug,
			name: row.name,
			categories: [],
		};
		found.set(row.slug, collection);
		if (row.category_slug !== null)
			collection.categories.push({
				slug: row.category_slug,
				name: row.category_name,
				image_url: row.image_url,
			});
	}
	return [...found.values()];
}

const COLLECTIONS = `SELECT c.slug, c.name, k.slug AS category_slug, k.name AS category_name, k.image_url
	FROM collections c LEFT JOIN categories k ON k.collection_id = c.id`;

export async function loadHome(): Promise<{
	products: string;
	collections: CollectionWithCategories[];
}> {
	const db = await database();
	const [rows, [counted]] = await Promise.all([
		db.all<CollectionRow>(`${COLLECTIONS} ORDER BY c.name, k.slug`),
		db.all<{ count: number | string }>('SELECT count(*) AS count FROM products'),
	]);
	return {
		products: Number(counted?.count ?? 0).toLocaleString('en-US'),
		collections: withCategories(rows),
	};
}

export async function loadCollection(slug: string): Promise<CollectionWithCategories | null> {
	const db = await database();
	return (
		withCategories(
			await db.all<CollectionRow>(`${COLLECTIONS} WHERE c.slug = $1 ORDER BY k.slug`, [slug]),
		)[0] ?? null
	);
}

type CategoryRow = {
	category: string;
	id: number | null;
	shelf: string;
	slug: string | null;
	name: string;
	image_url: string | null;
};

export async function loadCategory(slug: string): Promise<CategoryPage | null> {
	const db = await database();
	const [rows, [counted]] = await Promise.all([
		db.all<CategoryRow>(
			`SELECT k.name AS category, s.id, s.name AS shelf, b.slug, b.name, b.image_url
			FROM categories k LEFT JOIN subcollections s ON s.category_slug = k.slug LEFT JOIN subcategories b ON b.subcollection_id = s.id
			WHERE k.slug = $1 ORDER BY s.id, b.slug`,
			[slug],
		),
		db.all<{ count: number | string }>(
			`SELECT count(*) AS count FROM subcollections s JOIN subcategories b ON b.subcollection_id = s.id
			JOIN products p ON p.subcategory_slug = b.slug WHERE s.category_slug = $1`,
			[slug],
		),
	]);
	if (!rows[0]) return null;
	const page: CategoryPage = {
		name: rows[0].category,
		products: Number(counted?.count ?? 0),
		subcollections: [],
	};
	for (const row of rows) {
		if (row.id === null) continue;
		if (page.subcollections.at(-1)?.id !== row.id)
			page.subcollections.push({ id: row.id, name: row.shelf, subcategories: [] });
		if (row.slug !== null)
			page.subcollections
				.at(-1)!
				.subcategories.push({ slug: row.slug, name: row.name, image_url: row.image_url });
	}
	return page;
}

const CARD = 'slug, name, description, image_url';

export async function loadShelf(slug: string): Promise<{ products: ProductCard[] } | null> {
	const db = await database();
	const [shelf, products] = await Promise.all([
		db.all('SELECT slug FROM subcategories WHERE slug = $1', [slug]),
		db.all<ProductCard>(
			`SELECT ${CARD} FROM products WHERE subcategory_slug = $1 ORDER BY slug`,
			[slug],
		),
	]);
	return shelf.length > 0 ? { products } : null;
}

/** The product, and the rest of its shelf in the original's order: those after it, then those before it. */
export async function loadProduct(
	slug: string,
	shelf: string,
): Promise<{ product: Product; related: ProductCard[] } | null> {
	const db = await database();
	const [[product], products] = await Promise.all([
		db.all<Product>(`SELECT ${CARD}, price FROM products WHERE slug = $1`, [slug]),
		db.all<ProductCard>(
			`SELECT ${CARD} FROM products WHERE subcategory_slug = $1 ORDER BY slug`,
			[shelf],
		),
	]);
	if (!product) return null;
	const at = products.findIndex((other) => other.slug === product.slug);
	return {
		product: { ...product, price: Number(product.price).toFixed(2) },
		related: at < 0 ? products : [...products.slice(at + 1), ...products.slice(0, at)],
	};
}

const FOUND = `SELECT p.slug, p.name, p.image_url, s.category_slug, b.slug AS subcategory_slug
	FROM products p JOIN subcategories b ON b.slug = p.subcategory_slug JOIN subcollections s ON s.id = b.subcollection_id`;

/** The original's search: the start of the name for one or two letters, whole-word prefixes for more; five at most. */
async function searchNow(asked: string): Promise<Found[]> {
	const db = await database();
	// The original hands signs to to_tsquery as typed, and answers 500 to "abc!"; here they only part words.
	const words = asked.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
	type Row = {
		slug: string;
		name: string;
		image_url: string | null;
		category_slug: string;
		subcategory_slug: string;
	};
	let rows: Row[];
	if (asked.length <= 2) {
		const start = `${asked.replace(/[\\%_]/g, '\\$&')}%`;
		rows = await db.all(
			db.kind === 'postgres'
				? `${FOUND} WHERE p.name ILIKE $1 LIMIT 5`
				: `${FOUND} WHERE p.name LIKE $1 ESCAPE '\\' LIMIT 5`,
			[start],
		);
	} else if (words.length === 0) rows = [];
	else if (db.kind === 'postgres')
		rows = await db.all(
			// All matches first, by the index on the names. With the LIMIT in the same query Postgres expects five to turn up
			// soon and reads the whole table when they do not: 173 ms for a word nothing has, here 2 ms.
			`WITH matches AS MATERIALIZED (
				SELECT slug, name, image_url, subcategory_slug FROM products
				WHERE to_tsvector('english', name) @@ to_tsquery('english', $1)
			) ${FOUND.replace('FROM products p', 'FROM (SELECT * FROM matches LIMIT 5) p')}`,
			[words.map((word) => `${word}:*`).join(' & ')],
		);
	else
		rows = await db.all(
			`${FOUND} WHERE p.rowid IN (SELECT rowid FROM product_names WHERE product_names MATCH $1 ORDER BY rowid LIMIT 5)`,
			[words.map((word) => `"${word}"*`).join(' ')],
		);
	return rows.map(({ slug, name, image_url, category_slug, subcategory_slug }) => ({
		slug,
		name,
		image_url,
		href: `/products/${category_slug}/${subcategory_slug}/${slug}`,
	}));
}

/** Answers the original keeps for two hours too. One that fails is not kept. */
const TWO_HOURS = 2 * 60 * 60 * 1000;
const searches = new LRUCache<string, Found[]>({
	max: 5000,
	ttl: TWO_HOURS,
	fetchMethod: (asked) => searchNow(asked),
});
export const search = async (asked: string): Promise<Found[]> =>
	(await searches.fetch(asked)) ?? [];

const pictures = new LRUCache<string, string[]>({
	max: 5000,
	ttl: TWO_HOURS,
	fetchMethod: (path) => readPictures(path),
});
/** The small pictures a collection's, a category's or a shelf's page opens with; the names of the files only. */
export const picturesOf = async (path: string): Promise<string[]> =>
	(await pictures.fetch(path)) ?? [];

async function readPictures(path: string): Promise<string[]> {
	const parts = path.split('/').slice(1);
	const db = await database();
	const read = (sql: string, slug: string) => db.all<{ image_url: string | null }>(sql, [slug]);
	let rows: { image_url: string | null }[] = [];
	if (parts.length === 1)
		rows = await read(
			'SELECT image_url FROM categories WHERE collection_id = (SELECT id FROM collections WHERE slug = $1) ORDER BY slug LIMIT 15',
			parts[0]!,
		);
	else if (parts[0] === 'products' && parts.length === 2)
		rows = await read(
			`SELECT b.image_url FROM subcategories b JOIN subcollections s ON s.id = b.subcollection_id
			WHERE s.category_slug = $1 ORDER BY s.id, b.slug`,
			parts[1]!,
		);
	else if (parts[0] === 'products' && parts.length === 3)
		rows = await read(
			'SELECT image_url FROM products WHERE subcategory_slug = $1 ORDER BY slug LIMIT 60',
			parts[2]!,
		);
	return rows.flatMap(({ image_url }) =>
		image_url ? [image_url.slice(image_url.lastIndexOf('/') + 1)] : [],
	);
}
