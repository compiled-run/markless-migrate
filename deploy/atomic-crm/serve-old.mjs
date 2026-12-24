// Serves the original's built front end (deploy/atomic-crm/old/dist) as `serve -s` does: files by path, and
// index.html for any other path (the hash router's shell). One process, so local.sh can stop it by its pid.
//   node deploy/atomic-crm/serve-old.mjs 47350
// With --without-left-out it hides, by a style sheet, the controls the owner left out of the port (import, attachments), and
// has English only, with which the original shows no choice of language (translations).
// Only to tell which of a check's failures follow from their absence; the check that counts is against the original as it is.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('./old/dist/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json', '.webmanifest': 'application/manifest+json' };
const port = Number(process.argv[2] ?? 47350);
const LEFT_OUT = ['button:has(> svg.lucide-upload)', 'a[href="#/import"]', '[data-slot="form-item"]:has(> div > input[name="attachments"])', 'div:has(> button > svg.lucide-paperclip)'];
const style = process.argv.includes('--without-left-out') ? `<style>${LEFT_OUT.join(', ')} { display: none !important; }</style></head>` : undefined;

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
	if (style && file.endsWith('.js')) return void res.writeHead(200, { 'content-type': TYPES['.js'] }).end(readFileSync(file, 'utf8').replaceAll('(attach files, or change details)', '(change details)').replaceAll('{locale:`en`,name:`English`},{locale:`fr`,name:`Français`}', '{locale:`en`,name:`English`}'));
	res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': stat.size });
	if (req.method === 'HEAD') return void res.end();
	createReadStream(file).pipe(res);
}).listen(port, () => console.log(`old app on http://localhost:${port}/`));
