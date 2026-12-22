// Writes the made-up catalogue: tab-separated files for both databases, and the picture set both apps serve.
// The same data comes out on every run: node catalogue.mjs <folder>
import { createWriteStream, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const out = process.argv[2];
const PICTURES = 48;
const PRODUCTS = 40;
mkdirSync(join(out, 'pictures'), { recursive: true });

let seed = 20261222;
const random = () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(random() * list.length)];
const slugify = (name) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const departments = {
	'Drawing & Sketching': ['Pencils', 'Charcoal', 'Sketchbooks', 'Erasers'],
	'Painting Supplies': ['Brushes', 'Canvases', 'Palettes', 'Easels'],
	'Paper & Cardstock': ['Envelopes', 'Notebooks', 'Card Sheets', 'Folders'],
	'Sculpture & Modelling': ['Clays', 'Armatures', 'Carving Tools', 'Moulds'],
	Printmaking: ['Inks', 'Rollers', 'Lino Blocks', 'Stamps'],
	'Textile Crafts': ['Yarns', 'Needles', 'Fabrics', 'Threads'],
	Woodworking: ['Chisels', 'Clamps', 'Saws', 'Veneers'],
	'Jewellery Making': ['Beads', 'Chains', 'Pliers', 'Clasps'],
	'Framing & Display': ['Frames', 'Hooks', 'Mats', 'Shelves'],
	'Studio Furniture': ['Desks', 'Stools', 'Lamps', 'Drawers'],
	'Kids & Classroom': ['Crayons', 'Stickers', 'Scissors', 'Glues'],
	'Digital Art': ['Tablets', 'Styluses', 'Stands', 'Cables'],
};
const lines = ['Studio', 'Travel', 'Heritage'];
const shelves = {
	'For Every Day': ['Classic', 'Compact', 'Folding', 'Washable', 'Recycled', 'Pocket'],
	'For Professionals': ['Archival', 'Precision', 'Weighted', 'Reinforced', 'Fine Art', 'Workshop'],
	'For Gifts': ['Boxed', 'Limited', 'Handmade', 'Seasonal', 'Engraved', 'Miniature'],
};
const tones = ['Amber', 'Cobalt', 'Crimson', 'Ivory', 'Jade', 'Moss', 'Ochre', 'Plum', 'Slate', 'Teal'];
const makers = ['Alder', 'Birchwood', 'Calder', 'Dunmore', 'Elmhurst', 'Fenwick', 'Granby', 'Hartley'];
const claims = [
	'Made for steady hands and long sessions.',
	'Balanced, quiet and easy to clean.',
	'Holds its shape after years of use.',
	'A favourite of teachers and hobbyists.',
	'Finished by hand in small batches.',
	'Chosen for colour that does not fade.',
];
const uses = ['Comes ready to use', 'Packed in a sturdy tin', 'Sold as a set of three', 'Ships flat', 'Includes a spare part', 'Refills are sold separately'];

const files = {};
for (const name of ['collections', 'categories', 'subcollections', 'subcategories', 'products']) files[name] = createWriteStream(join(out, `${name}.tsv`));
const row = (table, ...cells) => files[table].write(`${cells.join('\t')}\n`);
// Every product has an address of its own, as in the original's store; the number at its end names one of the pictures.
const picture = (slug) => `https://bevgyjm5apuichhj.public.blob.vercel-storage.com/${slug}-${String(Math.floor(random() * PICTURES)).padStart(2, '0')}.jpg`;

const taken = new Set();
let collection = 0;
let shelf = 0;
let section = 0;
let total = 0;
for (const [department, goods] of Object.entries(departments)) {
	row('collections', ++collection, department, slugify(department));
	// In name order: the original asks for categories and shelves in no order, so it shows them as they were put in.
	const categories = goods.flatMap((good) => lines.map((line) => `${line} ${good}`)).sort();
		for (const category of categories) {
			row('categories', slugify(category), category, collection, picture(slugify(category)));
			for (const [name, styles] of Object.entries(shelves)) {
				row('subcollections', ++shelf, name, slugify(category));
				for (const style of [...styles].sort()) {
					const subcategory = `${style} ${category}`;
					row('subcategories', slugify(subcategory), subcategory, shelf, picture(slugify(subcategory)));
					// Three shelves unlike the rest: an empty one, one product, and many.
					const count = section === 0 ? 0 : section === 1 ? 1 : section === 2 ? 300 : PRODUCTS;
					section++;
					const names = new Set();
					while (names.size < count) names.add(`${pick(makers)} ${pick(tones)} ${subcategory}${count > 80 ? ` No. ${names.size + 1}` : ''}`);
					for (const product of names) {
						const slug = slugify(product);
						if (taken.has(slug)) throw new Error(`twice: ${slug}`);
						taken.add(slug);
						row('products', slug, product, `${product}. ${pick(claims)} ${pick(uses)}.`, (random() * 180 + 1.5).toFixed(2), slugify(subcategory), picture(slug));
						total++;
					}
				}
			}
		}
}
await Promise.all(Object.values(files).map((file) => new Promise((done) => file.end(done))));

await Promise.all(
	Array.from({ length: PICTURES }, async (_, number) => {
		const hue = Math.round((number * 360) / PICTURES);
		const back = (hue + 40) % 360;
		const shape = [
			`<circle cx="256" cy="256" r="${110 + (number % 5) * 14}"/>`,
			`<rect x="130" y="110" width="252" height="${230 + (number % 4) * 20}" rx="28"/>`,
			'<path d="M256 90 L420 400 L92 400 Z"/>',
			`<ellipse cx="256" cy="270" rx="170" ry="${80 + (number % 6) * 12}"/>`,
		][number % 4];
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs>
			<radialGradient id="g" cx="35%" cy="30%"><stop offset="0" stop-color="hsl(${hue},70%,72%)"/><stop offset="1" stop-color="hsl(${hue},65%,34%)"/></radialGradient>
			<linearGradient id="b" x2="0" y2="1"><stop offset="0" stop-color="hsl(${back},25%,94%)"/><stop offset="1" stop-color="hsl(${back},22%,76%)"/></linearGradient>
			<filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" seed="${number}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .22 0"/></filter></defs>
			<rect width="512" height="512" fill="url(#b)"/><ellipse cx="256" cy="430" rx="180" ry="26" fill="#0003"/>
			<g fill="url(#g)">${shape}</g><rect width="512" height="512" filter="url(#n)"/></svg>`;
		await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile(join(out, 'pictures', `${String(number).padStart(2, '0')}.jpg`));
	}),
);
console.log(`${collection} collections, ${section} subcategories, ${total} products, ${PICTURES} pictures`);
