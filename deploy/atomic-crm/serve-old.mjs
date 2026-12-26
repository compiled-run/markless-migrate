// Serves the original's built front end (deploy/atomic-crm/old/dist) as `serve -s` does: files by path, and
// index.html for any other path (the hash router's shell). One process, so local.sh can stop it by its pid.
//   node deploy/atomic-crm/serve-old.mjs 47350
// With --without-left-out it hides, by a style sheet, the controls the owner left out of the port (import, attachments), and
// has English only, with which the original shows no choice of language (translations).
// It also lets React nest more than 50 updates: on a busy machine the original's /companies has more, one for each of up to
// 100 pictures (Base UI's avatar sets its state in a layout effect), and shows "Something went wrong" in place of the page.
// With --without-store-keys as well, it does not write ra-core's lists of the names of its selections
// (RaStoreCRM.*.selectedIds.storeKeys, with the owner for acceptance): a check ends a journey at its first difference, and
// that one, which every list has, hid all that came after it.
// Only to tell which of a check's failures follow from their absence; the check that counts is against the original as it is.
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('./old/dist/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json', '.webmanifest': 'application/manifest+json' };
const port = Number(process.argv[2] ?? 47350);
const LEFT_OUT = ['button:has(> svg.lucide-upload)', 'a[href="#/import"]', '[data-slot="form-item"]:has(> div > input[name="attachments"])', 'div:has(> button > svg.lucide-paperclip)'];
const keys = process.argv.includes('--without-store-keys') ? `<script>{const set = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (!String(key).endsWith('.selectedIds.storeKeys')) set.call(this, key, value); };}</script>` : '';
const style = process.argv.includes('--without-left-out') ? `<style>${LEFT_OUT.join(', ')} { display: none !important; }</style>${keys}</head>` : undefined;

// In the bundle of the pinned commit; another build of it has other names.
const NESTED = 'if(50<gd)throw';
if (style && !readdirSync(join(ROOT, 'assets')).some((name) => name.endsWith('.js') && readFileSync(join(ROOT, 'assets', name), 'utf8').includes(NESTED))) throw new Error(`no ${NESTED} in the original's bundle: see the top of this file`);

createServer((req, res) => {
	const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
	let file = normalize(join(ROOT, path));
	if (!file.startsWith(ROOT)) return void res.writeHead(403).end();
	let stat;
	try {
		stat = statSync(file);
		if (stat.isDirectory()) {
			file = join(file, 'index.html');
			stat = statSync(file);
		}
	} catch {
		file = join(ROOT, 'index.html');
		stat = statSync(file);
	}
	if (style && file.endsWith('.html')) return void res.writeHead(200, { 'content-type': TYPES['.html'] }).end(readFileSync(file, 'utf8').replace('</head>', () => style));
	// The words that name attachments go too.
	if (style && file.endsWith('.js')) return void res.writeHead(200, { 'content-type': TYPES['.js'] }).end(readFileSync(file, 'utf8').replaceAll('(attach files, or change details)', '(change details)').replaceAll('{locale:`en`,name:`English`},{locale:`fr`,name:`Français`}', '{locale:`en`,name:`English`}').replace(NESTED, 'if(5000<gd)throw'));
	res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': stat.size });
	if (req.method === 'HEAD') return void res.end();
	createReadStream(file).pipe(res);
}).listen(port, () => console.log(`old app on http://localhost:${port}/`));
