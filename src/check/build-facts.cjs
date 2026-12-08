// Loaded into the old app's Node server with `node --require`, beside record-server.cjs: once the server listens, the paths
// its build answers with a fixed output are written to MARKLESS_MIGRATE_BUILD_FACTS as JSON { fixed: [path...] }: a Next.js
// build's prerendered routes that never revalidate, and its public files. What the build computes per request is not
// listed. A check reading the original's dataset (--original-build) re-observes a journey only when it asked for an answer
// that can change between runs. It records nothing the original's dataset holds, so it is no part of the producers' code.
const { readdirSync, readFileSync, renameSync, writeFileSync } = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const { join, relative, sep } = require('node:path');

function writeBuildFacts() {
	const out = process.env.MARKLESS_MIGRATE_BUILD_FACTS;
	if (!out) return;
	let manifest;
	try {
		manifest = JSON.parse(readFileSync('.next/prerender-manifest.json', 'utf8'));
	} catch {
		return;
	}
	const prerendered = Object.entries(manifest.routes ?? {}).filter(([, route]) => route.initialRevalidateSeconds === false).map(([path]) => path);
	let files = [];
	try {
		files = readdirSync('public', { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `/${relative('public', join(e.parentPath ?? e.path, e.name)).split(sep).join('/')}`);
	} catch {}
	const tmp = `${out}.${process.pid}`;
	writeFileSync(tmp, `${JSON.stringify({ fixed: [...new Set([...prerendered, ...files])].sort() })}\n`);
	renameSync(tmp, out);
}

for (const Server of [http.Server, https.Server]) {
	const emit = Server.prototype.emit;
	Server.prototype.emit = function factsEmit(event, ...args) {
		if (event === 'listening') writeBuildFacts();
		return emit.call(this, event, ...args);
	};
}
