// Loaded into the original with `--require`: answers its hosted services on this machine, and lets no request leave it.
// Neon's HTTP driver -> the local Postgres; Upstash -> counters in memory; Vercel Blob -> the local picture set;
// the app's own public address -> the app itself.
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const dns = require('node:dns');
const { Pool } = require('pg');

const hosts = {
	database: 'api.nextfaster.invalid',
	counters: 'kv.nextfaster.invalid',
	app: 'shop.nextfaster.invalid',
	pictures: 'bevgyjm5apuichhj.public.blob.vercel-storage.com',
};
const text = { getTypeParser: () => (value) => value };
let pool;
const database = () => (pool ??= new Pool({ connectionString: process.env.LOCAL_POSTGRES_URL, max: 10 }));

async function query({ query, params }) {
	const result = await database().query({ text: query, values: params, rowMode: 'array', types: text });
	return {
		command: result.command,
		rowCount: result.rowCount,
		rowAsArray: true,
		fields: result.fields.map(({ name, dataTypeID }) => ({ name, dataTypeID })),
		rows: result.rows,
	};
}

const counters = new Map();
// @upstash/ratelimit's sliding window script, in one process.
function slidingWindow([current, previous], [tokens, now, window, by]) {
	const share = (now % window) / window;
	const before = Math.floor((1 - share) * (counters.get(previous) ?? 0));
	const held = counters.get(current) ?? 0;
	if (before + held >= Number(tokens)) return -1;
	counters.set(current, held + Number(by));
	return Number(tokens) - (held + Number(by) + before);
}
function command([name, ...args]) {
	if (!/^eval/i.test(name)) return 1;
	const count = Number(args[1]);
	return slidingWindow(args.slice(2, 2 + count), args.slice(2 + count));
}

const wire = globalThis.fetch;
globalThis.fetch = async function localFetch(input, init) {
	const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
	const body = async () => JSON.parse(init?.body ?? (await input.text()));
	if (url.hostname === hosts.database) {
		const asked = await body();
		try {
			return Response.json(asked.queries ? { results: await Promise.all(asked.queries.map(query)) } : await query(asked));
		} catch (error) {
			return Response.json({ message: error.message, code: error.code }, { status: 400 });
		}
	}
	if (url.hostname === hosts.counters) {
		const asked = await body();
		if (Array.isArray(asked[0])) return Response.json(asked.map((one) => ({ result: command(one) })));
		return Response.json({ result: command(asked) });
	}
	if (url.hostname === hosts.pictures) {
		const number = /-(\d\d)\.jpg$/.exec(url.pathname)?.[1];
		if (!number) return new Response('No such picture', { status: 404 });
		const file = await readFile(join(process.env.LOCAL_PICTURES, `${number}.jpg`));
		return new Response(file, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000' } });
	}
	if (url.hostname === hosts.app) {
		url.protocol = 'http:';
		url.host = `127.0.0.1:${process.env.PORT}`;
		return wire(url, init);
	}
	return wire(input, init);
};

const lookup = dns.lookup;
dns.lookup = function localLookup(host, options, done) {
	if (/^(localhost$|127\.|::1$|0\.0\.0\.0$|::$)/.test(host || 'localhost')) return lookup.call(dns, host, options, done);
	const callback = done ?? options;
	const error = Object.assign(new Error(`local-services: no request leaves this machine (${host})`), { code: 'ENOTFOUND' });
	process.nextTick(callback, error);
};

// The original writes its styles into the page, and the font addresses in them (../media/...) then point at nothing: its Geist
// fonts are fetched and never used. LOCAL_FONTS=1 answers those addresses, for comparing pictures only.
if (process.env.LOCAL_FONTS) {
	const { Server } = require('node:http');
	const { emit } = Server.prototype;
	Server.prototype.emit = function (name, request, ...rest) {
		const font = name === 'request' && !request.url.startsWith('/_next/') && /\/media\/[^/?]+\.woff2$/.exec(request.url);
		if (font) request.url = `/_next/static${font[0]}`;
		return emit.call(this, name, request, ...rest);
	};
}
