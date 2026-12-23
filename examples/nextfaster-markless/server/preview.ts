import sharp from 'sharp';
import { database } from './db.ts';
import { resized } from './pictures.ts';

type Card = { name: string; image_url: string | null; words: string; price?: string };

/** What the original's three opengraph-image routes show of a category, a shelf or a product. */
async function cardOf(path: string): Promise<Card | null> {
	const [first, category, shelf, product, ...rest] = path.split('/').filter(Boolean);
	if (first !== 'products' || !category || rest.length > 0) return null;
	const db = await database();
	if (product) {
		const [row] = await db.all<{
			name: string;
			image_url: string;
			description: string;
			price: string | number;
		}>('SELECT name, image_url, description, price FROM products WHERE slug = $1', [product]);
		return row ? { ...row, words: row.description, price: Number(row.price).toFixed(2) } : null;
	}
	const [row] = await db.all<{ name: string; image_url: string }>(
		`SELECT name, image_url FROM ${shelf ? 'subcategories' : 'categories'} WHERE slug = $1`,
		[shelf ?? category],
	);
	if (!row) return null;
	let from = row.name;
	if (!shelf) {
		const shelves = await db.all<{ name: string }>(
			'SELECT name FROM subcollections WHERE category_slug = $1 ORDER BY id LIMIT 2',
			[category],
		);
		const examples = shelves.map(({ name }) => name).join(', ');
		from += `, including ${examples}${shelves.length > 1 ? ',' : ''} and more`;
	}
	return { ...row, words: `Choose from our selection of ${from}. In stock and ready to ship.` };
}

const escaped = (text: string) =>
	text.replace(/[<>&"]/g, (sign) => '&#' + sign.charCodeAt(0) + ';');

function lines(text: string, width: number): string[] {
	const out = [''];
	for (const word of text.split(' ')) {
		const last = out.at(-1)!;
		if (last && last.length + word.length + 1 > width) out.push(word);
		else out[out.length - 1] = last ? `${last} ${word}` : word;
	}
	return out;
}

/** The picture link previews show: 1200 by 630, the product's picture over its name, words and price. */
export async function preview(path: string): Promise<Buffer | null> {
	const card = await cardOf(path);
	if (!card) return null;
	const rows: string[] = [];
	let y = 400;
	const write = (text: string, size: number, wide: number, weight: number) => {
		for (const line of lines(text, wide)) {
			rows.push(
				`<text x="600" y="${y}" font-size="${size}" font-weight="${weight}">${escaped(line)}</text>`,
			);
			y += size * 1.2;
		}
	};
	write(card.name, 64, 32, 700);
	y -= 20;
	write(card.words, 24, 90, 400);
	y += 10;
	if (card.price) write('$' + card.price, 24, 90, 400);
	const words =
		'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="Arial, Helvetica, sans-serif" fill="#333" text-anchor="middle">' +
		rows.join('') +
		'</svg>';
	const name = card.image_url?.split('/').at(-1);
	const picture = name && (await resized(decodeURIComponent(name), 256));
	return sharp({ create: { width: 1200, height: 630, channels: 3, background: '#fff' } })
		.composite([
			...(picture ? [{ input: picture, left: 472, top: 60 }] : []),
			{ input: Buffer.from(words) },
		])
		.png()
		.toBuffer();
}
