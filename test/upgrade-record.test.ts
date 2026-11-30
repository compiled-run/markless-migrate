import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { record, type RouteRecord } from '../src/upgrade/record.ts';

// A quarter second of silence: enough for the page to start playing a file.
function wav(): Buffer {
	const samples = 2205;
	const b = Buffer.alloc(44 + samples * 2);
	b.write('RIFF', 0);
	b.writeUInt32LE(36 + samples * 2, 4);
	b.write('WAVEfmt ', 8);
	b.writeUInt32LE(16, 16);
	b.writeUInt16LE(1, 20);
	b.writeUInt16LE(1, 22);
	b.writeUInt32LE(8820, 24);
	b.writeUInt32LE(17640, 28);
	b.writeUInt16LE(2, 32);
	b.writeUInt16LE(16, 34);
	b.write('data', 36);
	b.writeUInt32LE(samples * 2, 40);
	return b;
}

const page = (spinWorks: boolean) => `<!doctype html><html lang="en"><head><title>Demo</title><style>
.demo { width: 420px; padding: 16px; }
.box { width: 80px; height: 80px; background: tomato; margin: 12px; transition: transform 0.3s; }
</style></head><body><main>
<button id="outside">Outside</button>
<section class="demo" aria-label="demo">
	<div class="box"></div>
	<button id="spin">Spin the box</button>
	<button id="shake">Shake the box</button>
	<label>Wind <input id="wind" type="range" min="0" max="10" value="0"></label> <output id="speed">Wind 0</output>
	<button id="lazy">Wake</button> <span id="awake">asleep</span>
	<input aria-label="Trap" id="trap">
	<button id="lot" style="width: 60px; height: 40px; position: relative">Build<i id="house" style="position: absolute; left: 6px; top: 22px; width: 14px; height: 14px; background: navy; display: none"></i></button> <span id="people">Population 0</span>
</section>
</main><script>
const box = document.querySelector('.box');
let turns = 0;
document.getElementById('spin').addEventListener('click', () => {
	${spinWorks ? "turns++; box.style.transform = 'rotate(' + turns * 45 + 'deg)'; new Audio('/sounds/spin.wav').play();" : ''}
});
document.getElementById('wind').addEventListener('input', (e) => { document.getElementById('speed').textContent = 'Wind ' + e.target.value; });
let ready = false;
document.getElementById('lazy').addEventListener('click', () => { if (!ready) { ready = true; return; } document.getElementById('awake').textContent = 'awake'; });
let people = 0;
document.getElementById('lot').addEventListener('click', () => { document.getElementById('house').style.display = 'block'; document.getElementById('people').textContent = 'Population ' + (people += 4); });
document.getElementById('trap').addEventListener('keydown', (e) => { if (e.key === 'Tab') e.preventDefault(); });
for (const type of ['click', 'pointerover', 'focus', 'keydown']) document.getElementById('outside').addEventListener(type, () => fetch('/outside-used?' + type));
</script></body></html>`;

async function serve(spinWorks: { now: boolean }, outside: string[]): Promise<{ server: Server; origin: string }> {
	const server = createServer((req, res) => {
		if (req.url?.startsWith('/outside-used')) outside.push(req.url);
		if (req.url?.startsWith('/sounds/')) {
			res.writeHead(200, { 'content-type': 'audio/wav' });
			res.end(wav());
			return;
		}
		res.writeHead(200, { 'content-type': 'text/html' });
		res.end(page(spinWorks.now));
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const address = server.address();
	if (!address || typeof address === 'string') throw new Error('no port');
	return { server, origin: `http://127.0.0.1:${address.port}` };
}

const control = (r: RouteRecord, name: string) => r.scopes.flatMap((s) => s.controls).find((c) => c.name === name);
const flags = (r: RouteRecord, name: string) => control(r, name)?.flags.map((f) => f.kind) ?? [];

test('upgrade record uses each control in the scope, flags what does not do what it shows, and compares with a kept record', async () => {
	const spin = { now: true };
	const outside: string[] = [];
	const { server, origin } = await serve(spin, outside);
	const dir = await mkdtemp(join(tmpdir(), 'mm-record-'));
	try {
		const options = { origin, routes: ['/demo'], scopes: ['.demo'], leave: [], dir: join(dir, 'record'), budgetSeconds: 90 };
		const [first] = await record(options);
		const r = first!.record;
		assert.equal(r.scopes.length, 1);
		assert.deepEqual(r.scopes[0]!.controls.map((c) => c.name).sort(), ['Build', 'Shake the box', 'Spin the box', 'Trap', 'Wake', 'Wind'].sort());

		assert.deepEqual(flags(r, 'Spin the box'), []);
		assert.ok(control(r, 'Spin the box')!.uses[0]!.picture, 'the spin moves the picture');
		assert.ok(control(r, 'Spin the box')!.uses[0]!.sounds.includes('/sounds/spin.wav'), 'the sound it played is named');
		assert.ok(flags(r, 'Shake the box').includes('dead'));
		assert.ok(flags(r, 'Shake the box').includes('label-mismatch'));
		assert.ok(flags(r, 'Shake the box').includes('silent'), 'silent while its sibling plays a sound');
		assert.ok(flags(r, 'Wind').includes('number-only'));
		// What a small control draws on itself is its answer, not its own look.
		assert.ok(control(r, 'Build')!.uses[0]!.picture, 'the house drawn on the lot is a change in the picture');
		assert.ok(!flags(r, 'Build').includes('number-only'));
		assert.ok(flags(r, 'Wake').includes('first-press-lost'));
		assert.match(r.scopes[0]!.traps.join(), /Trap \(Tab\)/);

		const md = await readFile(join(first!.dir, 'record.md'), 'utf8');
		assert.match(md, /## Controls that do not do what they show[\s\S]*\*\*DEAD\*\* scope 1, "Shake the box"/);
		assert.match(md, /\| Spin the box \| button \|/);
		const json = JSON.parse(await readFile(join(first!.dir, 'record.json'), 'utf8')) as RouteRecord;
		await readFile(join(first!.dir, json.scopes[0]!.rest.dark390!));
		await readFile(join(first!.dir, control(json, 'Spin the box')!.uses[0]!.strip!));
		assert.ok(['load', 'explore', 'a11y'].every((phase) => phase in r.profile), 'each phase is timed');

		assert.deepEqual(outside, [], 'nothing outside the scope was clicked, hovered, focused or typed into');

		const kept = join(dir, 'kept');
		await rm(kept, { recursive: true, force: true });
		await cp(first!.dir, kept, { recursive: true });
		const [same] = await record({ ...options, against: kept });
		assert.deepEqual(same!.record.against!.differences, [], 'an unchanged page reports no change');
		spin.now = false;
		const [second] = await record({ ...options, against: kept });
		const differences = second!.record.against!.differences;
		assert.ok(differences.some((d) => /"Spin the box", click: changed something before, nothing now/.test(d)), differences.join('\n'));
		assert.ok(differences.some((d) => /"Spin the box": newly flagged dead/.test(d)), differences.join('\n'));
		assert.ok(differences.every((d) => /"Spin the box"|no longer flagged silent/.test(d)), differences.join('\n'));
	} finally {
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});
