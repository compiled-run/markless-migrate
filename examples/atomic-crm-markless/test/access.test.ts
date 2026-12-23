// Who may write what, and what the file store takes and serves: the routes themselves, called as the server calls them,
// on SQLite by default, on the empty Postgres database TEST_DATABASE_URL names, or on a local D1 (TEST_D1=1). The rules are the original's
// (supabase/schemas/05_policies.sql, 06_grants.sql, 07_storage.sql, functions/*); LOG "Who may write what".
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? `file:${join(mkdtempSync(join(tmpdir(), 'atomic-access-')), 'test.db')}`;
process.env.ATOMIC_BLOCK_OUTSIDE = '1';
delete process.env.ATOMIC_E2E;

const { db } = await import('#db');
const { ddl } = await import('../server/schema.ts');
const { signIn, SESSION_COOKIE } = await import('../server/auth.ts');
const upload = (await import('../api/files.post.ts')).default;
const serve = (await import('../api/files/[id].get.ts')).default;
const insert = (await import('../api/rest/[resource].post.ts')).default;
const update = (await import('../api/rest/[resource].patch.ts')).default;
const remove = (await import('../api/rest/[resource].delete.ts')).default;
const createUser = (await import('../api/functions/v1/users.post.ts')).default;
const patchUser = (await import('../api/functions/v1/users.patch.ts')).default;
const merge = (await import('../api/functions/v1/merge_contacts.post.ts')).default;
const note = (await import('../api/functions/v1/add_note.post.ts')).default;
const move = (await import('../api/functions/v1/move_deal.post.ts')).default;
const resetPassword = (await import('../api/functions/v1/update_password.patch.ts')).default;
const signUp = (await import('../api/auth/signup.post.ts')).default;
const e2e = (await import('../api/e2e/[action].post.ts')).default;

type Who = 'admin' | 'member' | 'disabled' | 'nobody';
const cookies: Record<Who, string> = { admin: '', member: '', disabled: '', nobody: '' };
const ids: Record<string, number> = {};

type Route = (ctx: any) => Response | Promise<Response>;
async function call(route: Route, who: Who, path: string, params: Record<string, string>, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
	const url = new URL(path, 'http://crm.test');
	const raw = body instanceof Uint8Array ? body : body === undefined ? undefined : JSON.stringify(body);
	const request = new Request(url, { method: 'POST', body: raw as BodyInit | undefined, headers: { ...(cookies[who] ? { cookie: cookies[who] } : {}), ...headers } });
	return route({ request, url, params });
}
const rest = (route: Route, who: Who, resource: string, query = '', body?: unknown) => call(route, who, `/api/rest/${resource}${query}`, { resource }, body);
const config = async () => JSON.parse(((await db().get<{ config: string }>('select config from configuration where id = 1'))?.config as string) ?? 'null');

beforeAll(async () => {
	const d = db();
	await d.exec(ddl(d.dialect));
	for (const [who, administrator, disabled] of [['admin', true, false], ['member', false, false], ['disabled', false, false]] as const) {
		const now = new Date().toISOString();
		await d.run('insert into users (id, email, password_hash, created_at) values (?, ?, ?, ?)', [who, `${who}@crm.test`, await bcrypt.hash('secret-1', 4), now]);
		await d.run('insert into sales (first_name, last_name, email, user_id, administrator, disabled) values (?, ?, ?, ?, ?, ?)', [who, 'Test', `${who}@crm.test`, who, administrator, disabled]);
		cookies[who] = `${SESSION_COOKIE}=${(await signIn(d, `${who}@crm.test`, 'secret-1')).token}`;
		ids[who] = Number((await d.get<{ id: number }>('select id from sales where user_id = ?', [who]))!.id);
	}
	// Signed in before it was disabled: its session is still there.
	await d.run('update sales set disabled = ? where id = ?', [true, ids.disabled!]);
	await d.run('insert into configuration (id, config) values (?, ?)', [1, JSON.stringify({ title: 'Ours' })]);
});
afterAll(() => db().close());

describe('the configuration', () => {
	it('is updated by an administrator only', async () => {
		for (const [who, status] of [['member', 403], ['disabled', 401], ['nobody', 401]] as const) expect((await rest(update, who, 'configuration', '?id=eq.1', { config: { title: who } })).status, who).toBe(status);
		expect(await config()).toEqual({ title: 'Ours' });
		expect((await rest(update, 'admin', 'configuration', '?id=eq.1', { config: { title: 'New' } })).status).toBe(200);
		expect(await config()).toEqual({ title: 'New' });
	});
	it('is not deleted by anyone, as the original has no policy for it', async () => {
		for (const [who, status] of [['member', 403], ['disabled', 401], ['nobody', 401], ['admin', 403]] as const) expect((await rest(remove, who, 'configuration', '?id=eq.1')).status, who).toBe(status);
		expect(await config()).toEqual({ title: 'New' });
	});
	it('is inserted by an administrator only', async () => {
		await db().run('delete from configuration');
		for (const [who, status] of [['member', 403], ['disabled', 401], ['nobody', 401]] as const) expect((await rest(insert, who, 'configuration', '', { id: 1, config: { title: who } })).status, who).toBe(status);
		expect(await config()).toBeNull();
		expect((await rest(insert, 'admin', 'configuration', '', { id: 1, config: { title: 'Again' } })).status).toBe(201);
		expect(await config()).toEqual({ title: 'Again' });
	});
});

describe('the CRM records', () => {
	const RECORDS: Record<string, () => Record<string, unknown>> = {
		companies: () => ({ name: 'Acme' }),
		contacts: () => ({ first_name: 'Ada', last_name: 'L', email_jsonb: [], phone_jsonb: [], tags: [] }),
		deals: () => ({ name: 'Deal', stage: 'won', contact_ids: [], categories: [] }),
		tags: () => ({ name: 'vip', color: '#fff' }),
		tasks: () => ({ text: 'Call', type: 'none', contact_id: ids.contact, due_date: new Date().toISOString() }),
		contact_notes: () => ({ text: 'Note', contact_id: ids.contact }),
		deal_notes: () => ({ text: 'Note', deal_id: ids.deal }),
		favicons_excluded_domains: () => ({ domain: 'example.com' }),
	};
	beforeAll(async () => {
		ids.contact = (await (await rest(insert, 'admin', 'contacts', '', RECORDS.contacts!())).json())[0].id;
		ids.deal = (await (await rest(insert, 'admin', 'deals', '', RECORDS.deals!())).json())[0].id;
	});
	for (const [resource, record] of Object.entries(RECORDS))
		it(`${resource}: any signed-in user inserts, updates and deletes; no one else does`, async () => {
			const made = await rest(insert, 'member', resource, '', record());
			expect(made.status).toBe(201);
			const { id } = (await made.json())[0];
			for (const who of ['disabled', 'nobody'] as const) {
				expect((await rest(insert, who, resource, '', record())).status).toBe(401);
				expect((await rest(update, who, resource, `?id=eq.${id}`, record())).status).toBe(401);
				expect((await rest(remove, who, resource, `?id=eq.${id}`)).status).toBe(401);
			}
			expect((await rest(update, 'member', resource, `?id=eq.${id}`, record())).status).toBe(200);
			expect((await rest(remove, 'member', resource, `?id=eq.${id}`)).status).toBe(200);
		});
	it('no write without a filter', async () => {
		expect((await rest(remove, 'admin', 'tags')).status).toBe(400);
		expect((await rest(update, 'admin', 'tags', '', { name: 'all' })).status).toBe(400);
	});
	it('no write through a view, nor to what the API does not serve', async () => {
		for (const name of ['contacts_summary', 'companies_summary', 'activity_log', 'init_state']) for (const [route, body] of [[insert, { first_name: 'x' }], [update, { first_name: 'x' }], [remove, undefined]] as const) expect((await rest(route, 'admin', name, '?id=eq.1', body)).status, name).toBe(400);
		for (const name of ['users', 'sessions', 'auth_tokens', 'files', 'sent_emails', 'sale_emails']) for (const route of [insert, update, remove]) expect((await rest(route, 'admin', name, '?id=eq.1', {})).status, name).toBe(404);
	});
});

describe('users', () => {
	it('sales are not written directly, by an administrator either', async () => {
		for (const who of ['admin', 'member'] as const) for (const route of [insert, update, remove]) expect((await rest(route, who, 'sales', `?id=eq.${ids.member}`, { administrator: true })).status).toBe(403);
	});
	it('are created by an administrator only', async () => {
		const body = { email: 'new@crm.test', first_name: 'New', last_name: 'User', password: 'secret-2' };
		process.env.PUBLIC_ORIGIN = 'https://crm.example';
		for (const who of ['member', 'disabled', 'nobody'] as const) expect((await call(createUser, who, '/api/functions/v1/users', {}, body)).status, who).toBe(401);
		expect((await call(createUser, 'admin', '/api/functions/v1/users', {}, body)).status).toBe(200);
		delete process.env.PUBLIC_ORIGIN;
	});
	it('a member changes only their own, and never their role', async () => {
		const patch = (who: Who, body: unknown) => call(patchUser, who, '/api/functions/v1/users', {}, body);
		expect((await patch('member', { sales_id: ids.admin, first_name: 'Taken', last_name: 'Over' })).status).toBe(401);
		expect((await patch('member', { sales_id: ids.member, first_name: 'Me', last_name: 'Too', administrator: true, disabled: true })).status).toBe(200);
		const me = (await db().get<{ administrator: unknown; disabled: unknown; first_name: string }>('select administrator, disabled, first_name from sales where id = ?', [ids.member!]))!;
		expect([Boolean(me.administrator), Boolean(me.disabled), me.first_name]).toEqual([false, false, 'Me']);
	});
	it('the merge and the password email are for signed-in users; sign-up only while there is no user', async () => {
		for (const who of ['disabled', 'nobody'] as const) {
			expect((await call(merge, who, '/x', {}, { loserId: 1, winnerId: 2 })).status).toBe(401);
			expect((await call(resetPassword, who, '/x', {})).status).toBe(401);
		}
		expect((await call(signUp, 'nobody', '/x', {}, { email: 'intruder@crm.test', password: 'secret-3' })).status).toBe(500);
		expect(await db().get('select id from users where email = ?', ['intruder@crm.test'])).toBeUndefined();
	});
	it('links in emails never point to the host a request names', async () => {
		const { originOf } = await import('../server/http.ts');
		const from = (address: string) => originOf({ url: new URL(address) });
		expect(from('http://127.0.0.1:47360/x')).toBe('http://127.0.0.1:47360');
		expect(() => from('https://attacker.test/x')).toThrow('PUBLIC_ORIGIN');
		process.env.PUBLIC_ORIGIN = 'https://crm.example';
		expect(from('https://attacker.test/x')).toBe('https://crm.example');
		delete process.env.PUBLIC_ORIGIN;
	});
	it('the test-only endpoint is not there without its switch', async () => {
		expect((await call(e2e, 'admin', '/api/e2e/resetDb', { action: 'resetDb' }, {})).status).toBe(404);
	});
});

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const pad = Array.from<number>({ length: 32 }).fill(0);
const PICTURES = {
	'image/png': bytes([0x89], 'PNG\r\n\x1a\n', [0, 0, 0, 13], 'IHDR', pad),
	'image/jpeg': bytes([0xff, 0xd8, 0xff, 0xe0, 0, 16], 'JFIF', pad),
	'image/gif': bytes('GIF89a', pad),
	'image/webp': bytes('RIFF', [0x24, 0, 0, 0], 'WEBPVP8 ', pad),
};
const REFUSED = {
	svg: bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
	'svg with an XML head': bytes('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'),
	html: bytes('<!doctype html><script>alert(1)</script>'),
	pdf: bytes('%PDF-1.7\n', pad),
	'a PNG signature and no more': bytes([0x89], 'PNG\r\n\x1a\n', pad),
	'too short': bytes('GIF89a'),
	random: new Uint8Array(randomBytes(64)).fill(0x41, 0, 4),
};
const SAFE = (res: Response) => {
	expect(res.headers.get('x-content-type-options')).toBe('nosniff');
	expect(res.headers.get('content-security-policy')).toBe("sandbox; default-src 'none'");
};
const get = (id: string) => serve({ params: { id }, request: new Request(`http://crm.test/api/files/${id}`), url: new URL(`http://crm.test/api/files/${id}`) } as any);

describe('a note added', () => {
	const add = (who: Who, body: unknown) => call(note, who, '/x', {}, body);
	it('is for signed-in users, and takes its contact along; one that fails changes neither', async () => {
		const contact = (await (await rest(insert, 'admin', 'contacts', '', { first_name: 'Ann', last_name: 'Lee', status: 'cold' })).json())[0];
		const one = { contact_id: contact.id, text: 'Called', date: '2026-12-01T10:00:00.000Z', status: 'hot', sales_id: ids.member };
		const now = async () => {
			const row = (await db().get<{ status: string; last_seen: string }>('select status, last_seen from contacts where id = ?', [contact.id]))!;
			const notes = Number((await db().get<{ n: number }>('select count(*) as n from contact_notes where contact_id = ?', [contact.id]))!.n);
			return [row.status, row.last_seen && new Date(row.last_seen).toISOString(), notes];
		};
		const before = await now();
		for (const who of ['nobody', 'disabled'] as const) expect((await add(who, { resource: 'contact_notes', note: one })).status, who).toBe(401);
		expect((await add('member', { resource: 'sales', note: one })).status).toBe(400);
		expect((await add('member', { resource: 'contact_notes', note: { ...one, contact_id: 999_999 } }).then((answer) => answer.ok, () => false))).toBe(false);
		expect(Number((await db().get<{ n: number }>('select count(*) as n from contact_notes where contact_id = 999999'))!.n)).toBe(0);
		expect(await now()).toEqual(before);
		const answer = await add('member', { resource: 'contact_notes', note: one });
		expect([answer.status, (await answer.json()).text]).toEqual([201, 'Called']);
		expect(await now()).toEqual(['hot', '2026-12-01T10:00:00.000Z', 1]);
	});
});

describe('a deal moved on the board', () => {
	const deals: Record<string, number> = {};
	const name = (id: number) => Object.keys(deals).find((key) => deals[key] === id);
	const board = async () => {
		const rows = await db().all<{ id: number; stage: string; index: number }>('select id, stage, "index" from deals order by stage, "index"');
		return rows.filter((row) => name(Number(row.id))).map((row) => `${row.stage} ${row.index} ${name(Number(row.id))}`);
	};
	const put = (who: Who, dealId: unknown, stage: unknown, at: unknown) => call(move, who, '/x', {}, { dealId, stage, at });
	beforeAll(async () => {
		for (const [stage, names] of [['won', ['a', 'b', 'c', 'd']], ['lost', ['x', 'y']]] as const)
			for (const [index, one] of names.entries()) deals[one] = (await (await rest(insert, 'admin', 'deals', '', { name: one, stage, index })).json())[0].id;
	});
	it('is for signed-in users, and says what is missing', async () => {
		for (const who of ['nobody', 'disabled'] as const) expect((await put(who, deals.a, 'lost', null)).status, who).toBe(401);
		expect((await put('member', undefined, 'lost', null)).status).toBe(400);
		expect((await put('member', 999_999, 'lost', null)).status).toBe(404);
		expect(await board()).toEqual(['lost 0 x', 'lost 1 y', 'won 0 a', 'won 1 b', 'won 2 c', 'won 3 d']);
	});
	it('goes down and up in its column, the others closing up', async () => {
		expect((await put('member', deals.a, 'won', deals.c)).status).toBe(200);
		expect(await board()).toEqual(['lost 0 x', 'lost 1 y', 'won 0 b', 'won 1 c', 'won 2 a', 'won 3 d']);
		await put('member', deals.d, 'won', deals.c);
		expect(await board()).toEqual(['lost 0 x', 'lost 1 y', 'won 0 b', 'won 1 d', 'won 2 c', 'won 3 a']);
	});
	it('goes to another column, in the place of a deal', async () => {
		await put('member', deals.d, 'lost', deals.y);
		expect(await board()).toEqual(['lost 0 x', 'lost 1 d', 'lost 2 y', 'won 0 b', 'won 1 c', 'won 2 a']);
	});
	it('two at once leave each place taken once', async () => {
		await Promise.all([put('member', deals.b, 'lost', deals.x), put('admin', deals.a, 'lost', deals.x)]);
		const places = await board();
		expect(places.filter((one) => one.startsWith('lost')).map((one) => one.split(' ')[1])).toEqual(['0', '1', '2', '3', '4']);
		expect(places.filter((one) => one.startsWith('won'))).toEqual(['won 0 c']);
	});
	it('many at once, too', async () => {
		const names = Object.keys(deals);
		for (let round = 0; round < 6; round++) {
			await Promise.all(names.map((one, i) => put('member', deals[one], (round + i) % 2 ? 'won' : 'lost', deals[names[(i + round) % names.length]!])));
			const places = await board();
			for (const stage of ['won', 'lost']) {
				const taken = places.filter((one) => one.startsWith(stage)).map((one) => Number(one.split(' ')[1]));
				expect(new Set(taken).size, places.join()).toBe(taken.length);
			}
		}
	});
});

describe('the file store', () => {
	for (const [type, content] of Object.entries(PICTURES))
		it(`takes ${type}, whatever the sender calls it, and serves it as what it is`, async () => {
			const res = await call(upload, 'member', '/api/files?ext=html', {}, content, { 'content-type': 'text/html' });
			expect(res.status).toBe(201);
			const stored = await res.json();
			expect(stored.type).toBe(type);
			expect(stored.path).toMatch(/^[0-9a-f-]{36}\.(png|jpg|gif|webp)$/);
			const served = await get(stored.path);
			expect([served.status, served.headers.get('content-type'), served.headers.get('content-disposition')]).toEqual([200, type, 'inline']);
			expect(new Uint8Array(await served.arrayBuffer())).toEqual(content);
			SAFE(served);
		});
	for (const [name, content] of Object.entries(REFUSED))
		it(`refuses ${name}, sent as a PNG`, async () => {
			expect((await call(upload, 'admin', '/api/files?ext=png', {}, content, { 'content-type': 'image/png' })).status).toBe(415);
		});
	it('refuses a file that is empty or too large', async () => {
		expect((await call(upload, 'member', '/api/files', {}, new Uint8Array())).status).toBe(400);
		const large = new Uint8Array(5 * 1024 * 1024 + 1);
		large.set(PICTURES['image/png']);
		expect((await call(upload, 'member', '/api/files', {}, large)).status).toBe(413);
	});
	it('takes nothing from a visitor or a disabled user', async () => {
		for (const who of ['nobody', 'disabled'] as const) expect((await call(upload, who, '/api/files', {}, PICTURES['image/png'])).status).toBe(401);
	});
	it('serves a row that is not a picture as a download, whatever type it was stored with', async () => {
		for (const [id, type, content] of [['old.svg', 'image/svg+xml', REFUSED.svg], ['old.html', 'text/html', REFUSED.html], ['old.png', 'image/png', REFUSED.html]] as const) {
			await db().run('insert into files (id, content_type, bytes, created_at) values (?, ?, ?, ?)', [id, type, content, new Date().toISOString()]);
			const res = await get(id);
			expect([res.headers.get('content-type'), res.headers.get('content-disposition')], id).toEqual(['application/octet-stream', 'attachment']);
			SAFE(res);
		}
	});
	it('answers a missing file as safely', async () => {
		const res = await get('nothing');
		expect(res.status).toBe(404);
		SAFE(res);
	});
});

it.runIf(process.env.TEST_D1)('on D1, a picture larger than a row holds is refused as too large; one that fits is kept whole', async () => {
	const picture = (size: number) => {
		const bytes = new Uint8Array(size).fill(7);
		bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
		return bytes;
	};
	expect((await call(upload, 'member', '/api/files', {}, picture(2_100_000))).status).toBe(413);
	const kept = await call(upload, 'member', '/api/files', {}, picture(1_900_000));
	expect(kept.status).toBe(201);
	const { path } = (await kept.json()) as { path: string };
	const served = new Uint8Array(await (await call(serve, 'nobody', `/api/files/${path}`, { id: path })).arrayBuffer());
	expect(Buffer.compare(served, picture(1_900_000))).toBe(0);
});
