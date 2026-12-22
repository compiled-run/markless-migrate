import { useRequest } from 'nitro/context';
import { cookie, readCookie } from './cookies.ts';
import { database } from './db.ts';

export type CartItem = { productSlug: string; quantity: number };
export type OrderLine = {
	slug: string;
	name: string;
	description: string;
	image_url: string | null;
	price: string;
	cost: string;
	quantity: number;
	href: string;
};
export type Order = { lines: OrderLine[]; count: number; total: string };

const WEEK = 60 * 60 * 24 * 7;

/** The cart is the original's cookie: `[{ productSlug, quantity }]`. Anything else in it is an empty cart. */
export function readCart(request: Request): CartItem[] {
	const value = readCookie(request, 'cart');
	if (!value) return [];
	try {
		const items: unknown = JSON.parse(value);
		const sound =
			Array.isArray(items) &&
			items.every(
				(item) =>
					typeof item?.productSlug === 'string' &&
					Number.isSafeInteger(item.quantity) &&
					item.quantity > 0,
			);
		return sound ? items.map(({ productSlug, quantity }) => ({ productSlug, quantity })) : [];
	} catch {
		return [];
	}
}

export const cartCookie = (items: CartItem[]) =>
	cookie('cart', JSON.stringify(items), { maxAge: WEEK, sameSite: 'Strict' });
export const countCart = (items: CartItem[]) => items.reduce((sum, item) => sum + item.quantity, 0);

export function addToCart(items: CartItem[], productSlug: string, quantity: number): CartItem[] {
	return items.some((item) => item.productSlug === productSlug)
		? items.map((item) =>
				item.productSlug === productSlug
					? { productSlug, quantity: item.quantity + quantity }
					: item,
			)
		: [...items, { productSlug, quantity }];
}

export async function productExists(slug: string): Promise<boolean> {
	const db = await database();
	return (await db.all('SELECT slug FROM products WHERE slug = $1', [slug])).length > 0;
}

type Row = {
	slug: string;
	name: string;
	description: string;
	image_url: string | null;
	price: string | number;
	subcategory_slug: string;
	category_slug: string;
};

/** The visitor's cart with its products. Prices are added in cents, so a long cart never shows a rounding error. */
export async function loadOrder(request: Request = useRequest()): Promise<Order> {
	const items = readCart(request);
	if (items.length === 0) return { lines: [], count: 0, total: '0.00' };
	const db = await database();
	const rows = await db.all<Row>(
		`SELECT p.slug, p.name, p.description, p.image_url, p.price, p.subcategory_slug, s.category_slug
		FROM products p JOIN subcategories b ON b.slug = p.subcategory_slug JOIN subcollections s ON s.id = b.subcollection_id
		WHERE p.slug IN (${items.map((_, i) => `$${i + 1}`).join(', ')}) ORDER BY p.slug`,
		items.map((item) => item.productSlug),
	);
	const quantities = new Map(items.map((item) => [item.productSlug, item.quantity]));
	let total = 0;
	const lines = rows.map(({ price, subcategory_slug, category_slug, ...product }) => {
		const quantity = quantities.get(product.slug) ?? 0;
		const cents = Math.round(Number(price) * 100);
		total += cents * quantity;
		return {
			...product,
			quantity,
			price: (cents / 100).toFixed(2),
			cost: ((cents * quantity) / 100).toFixed(2),
			href: `/products/${category_slug}/${subcategory_slug}/${product.slug}`,
		};
	});
	return { lines, count: countCart(items), total: (total / 100).toFixed(2) };
}
