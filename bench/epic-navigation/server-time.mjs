// The servers alone: no browser, no proxy, no added network. One request at a time straight to each server over a kept-open
// connection, signed in, versions and pages in random order. Time from sending the request to the first and to the last byte.
import http from 'node:http';
import { VERSIONS } from './config.mjs';
import { NOTE_PATHS, PAGES } from './journeys.mjs';

const ROUNDS = 100;

function ask(agent, port, url, headers) {
	return new Promise((done, failed) => {
		const from = performance.now();
		const request = http.get({ host: '127.0.0.1', port, path: url, agent, headers: { host: 'localhost', 'x-forwarded-proto': 'https', 'accept-encoding': 'gzip, deflate, br', 'user-agent': 'bench', ...headers } }, (answer) => {
			const first = performance.now() - from;
			let bytes = 0;
			answer.on('data', (chunk) => (bytes += chunk.length));
			answer.on('end', () => done({ first, last: performance.now() - from, bytes, status: answer.statusCode }));
		});
		request.on('error', failed);
	});
}

/** The request a press makes, by app: what the browser was seen sending (BENCH_TRACE=1 shows it). */
const NAVIGATION = {
	original: (page) => ({ url: `${page}.data`, headers: { accept: '*/*' } }),
	port: (page) => ({ url: `/_markless/fragment${page}`, headers: { accept: '*/*' } }),
};
const cookies = (state) => state.cookies.map((c) => `${c.name}=${c.value}`).join('; ');

/** Fifty rounds of every page, so the servers' own code has been compiled before anything is timed. */
export async function warmServers(names, states) {
	const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
	await Promise.all(VERSIONS.filter((v) => names.includes(v.name)).map(async (version) => {
		for (let i = 0; i < 50; i++) {
			for (const url of Object.values(PAGES)) await ask(agent, version.serverPort, url, { cookie: cookies(states[version.name]) });
			const { url, headers } = NAVIGATION[version.app](NOTE_PATHS[i % NOTE_PATHS.length]);
			await ask(agent, version.serverPort, url, { cookie: cookies(states[version.name]), ...headers });
		}
	}));
	agent.destroy();
}

export async function measureServers(names, states, shuffle) {
	const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
	const versions = VERSIONS.filter((v) => names.includes(v.name) && !v.again);
	const kinds = [...Object.entries(PAGES).map(([name, url]) => ({ name: `${name} page`, get: () => ({ url, headers: { accept: 'text/html' } }) })), { name: 'note switch request', get: (version, i) => NAVIGATION[version.app](NOTE_PATHS[i % NOTE_PATHS.length]) }];
	const results = {};
	for (let i = -20; i < ROUNDS; i++)
		for (const kind of shuffle(kinds))
			for (const version of shuffle(versions)) {
				const { url, headers } = kind.get(version, i + 20);
				const cookie = cookies(states[version.name]);
				const { first, last, bytes, status } = await ask(agent, version.serverPort, url, { cookie, ...headers });
				if (status !== 200) throw new Error(`${version.name} answered ${status} to ${url}`);
				if (i >= 0) ((results[version.name] ??= {})[kind.name] ??= []).push([+first.toFixed(2), +last.toFixed(2), bytes]);
			}
	agent.destroy();
	return results;
}
