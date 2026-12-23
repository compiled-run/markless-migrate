// Turns a port's Cloudflare build into static files alone: node deploy/static-port.mjs <app dir>
// For a port whose every page is a file. The build's own Worker is asked once, here, for the not-found page; then its code is
// removed and .output/server/wrangler.json names the files only, so no request can run (or bill) a function. What the Worker
// answered by code becomes files Cloudflare reads: 404.html, and _redirects from the app's own tables:
//   lib/redirects.json       [{ from, to, status }]: an exact path, or `/*.txt` to `/:splat.md`, written out for each file it leads to
//   lib/route-aliases.json   { "/address": "/file" }: a file that also answers at another address
// deploy/cloudflare.sh port uploads the result, and deploy/<site>/ci-serve.sh serves it, as they do a build with a Worker.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { WORKERS_COMPATIBILITY_DATE } from '../src/convert/workers.ts';

const app = resolve(process.argv[2] ?? '');
const files = join(app, '.output/public');
const server = join(app, '.output/server');
const config = join(server, 'wrangler.json');
if (!existsSync(join(server, 'index.mjs'))) throw new Error(`${server} has no Worker: build the app with NITRO_PRESET=cloudflare-module first`);

/** The page an unknown address shows, as the build's own Worker answers it in the local Workers runtime. */
async function notFoundPage() {
	const port = 20000 + Math.floor(Math.random() * 20000);
	const child = spawn(process.execPath, [join(import.meta.dirname, 'shadcn-ui/serve-cloudflare-output.mjs'), config, String(port)], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
	try {
		await new Promise((ready, failed) => {
			let printed = '';
			child.stdout.on('data', (chunk) => (printed += chunk).includes('serving http') && ready());
			child.on('exit', (code) => failed(new Error(`the build's Worker did not start (exit ${code})`)));
		});
		const response = await fetch(`http://127.0.0.1:${port}/no-page-has-this-address`);
		const html = await response.text();
		if (response.status !== 404 || !/<html/i.test(html)) throw new Error(`the Worker answers an unknown address with ${response.status}, not with a not-found page`);
		// The page is the file /404.html, which is the address its own head names.
		return html.replaceAll('/no-page-has-this-address', '/404.html');
	} finally {
		child.kill();
	}
}

const read = (file, otherwise) => (existsSync(join(app, file)) ? JSON.parse(readFileSync(join(app, file), 'utf8')) : otherwise);
const inOrder = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `/${relative(files, join(e.parentPath, e.name))}`).sort();

const html = await notFoundPage();
writeFileSync(join(files, '404.html'), html);

for (const [address, file] of Object.entries(read('lib/route-aliases.json', {}))) {
	const at = join(files, /\.\w+$/.test(address) ? address : `${address}.html`);
	const from = [join(files, file), join(files, `${file}.html`), join(files, file, 'index.html')].find((f) => /\.\w+$/.test(f) && existsSync(f));
	if (!from) throw new Error(`lib/route-aliases.json: no file for ${file}`);
	if (existsSync(at)) continue;
	mkdirSync(dirname(at), { recursive: true });
	cpSync(from, at);
}

const built = inOrder(files);
const redirects = [];
const add = (from, to, status) => redirects.some(([other]) => other === from) || redirects.push([from, to, status]);
for (const { from, to, status } of read('lib/redirects.json', [])) {
	const [ends, become] = [/^\/\*(\.\w+)$/.exec(from)?.[1], /^\/:splat(\.\w+)$/.exec(to)?.[1]];
	if (ends && become) {
		// A file already there answers for itself (/llms.txt), as in the original's own rules.
		for (const file of built.filter((f) => f.endsWith(become))) {
			const address = file.slice(0, -become.length) + ends;
			if (!built.includes(address)) add(address, file, status);
		}
	} else if (/[*:]/.test(from)) throw new Error(`lib/redirects.json: no way to write ${from} out as files`);
	else if (from !== to) add(from, to, status);
}
// Cloudflare sends an address with a character it writes encoded (/plugins/@scope/name) on to its encoded form, one more trip and
// another address in the bar. A rule with status 200 answers it in place.
const encoded = (path) => path.split('/').map(encodeURIComponent).join('/');
for (const dir of new Set(built.map((file) => dirname(file)))) {
	if (dir !== encoded(dir) && dir === encodeURI(dir)) add(`${dir}/*`, `${encoded(dir)}/:splat`, 200);
}
// Cloudflare drops rules past 2,000 without failing the upload.
if (redirects.length > 2000) throw new Error(`${redirects.length} redirects; Cloudflare reads 2,000`);
rmSync(join(files, '_redirects'), { force: true });
if (redirects.length) writeFileSync(join(files, '_redirects'), `${redirects.map((r) => r.join(' ')).join('\n')}\n`);

rmSync(server, { recursive: true });
mkdirSync(server);
const assets = { directory: '../public', html_handling: 'auto-trailing-slash', not_found_handling: '404-page' };
writeFileSync(config, `${JSON.stringify({ compatibility_date: WORKERS_COMPATIBILITY_DATE, assets }, null, 2)}\n`);
console.log(`static files only: ${inOrder(files).length} files, ${redirects.length} redirects, no Worker code`);
