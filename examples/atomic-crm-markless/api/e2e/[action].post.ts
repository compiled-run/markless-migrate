// Test-only: what the original's e2e/fixtures.ts does through the Supabase admin client, for the port's own copy of
// that file (deploy/atomic-crm/e2e/fixtures.ts). Answers only when the server runs with ATOMIC_E2E=1.
import type { EndpointHttpContext } from '@markless/router';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { bodyOf, db, errorResponse, json } from '../../server/http.ts';
import { getById } from '../../server/rest.ts';
import { TABLES } from '../../server/schema.ts';
import { insertRows } from '../../server/write.ts';

async function createUser(body: { email: string; password: string }) {
	const d = db();
	const id = randomUUID();
	const email = body.email.trim().toLowerCase();
	await d.tx(async (tx) => {
		const first = !(await tx.get('select id from sales limit 1'));
		await tx.run('insert into users (id, email, password_hash, created_at) values (?, ?, ?, ?)', [id, email, await bcrypt.hash(body.password, 10), new Date().toISOString()]);
		await tx.run('insert into sales (first_name, last_name, email, user_id, administrator, disabled) values (?, ?, ?, ?, ?, ?)', ['Pending', 'Pending', email, id, first, false]);
	});
	return { id, email };
}

const ACTIONS: Record<string, (body: any) => Promise<unknown>> = {
	async resetDb() {
		const d = db();
		await d.tx(async (tx) => {
			for (const table of Object.keys(TABLES).reverse()) await tx.run(`delete from "${table}"`);
		});
		return {};
	},
	createUser,
	async createSales(body: { first_name: string; last_name: string; email: string; password: string; administrator?: boolean }) {
		const user = await createUser(body);
		await db().run('update sales set first_name = ?, last_name = ?, administrator = ? where user_id = ?', [body.first_name, body.last_name, Boolean(body.administrator), user.id]);
		const row = await db().get<{ id: number }>('select id from sales where user_id = ?', [user.id]);
		return getById(db(), 'sales', row!.id);
	},
	async createCompany(body: { name: string; salesId: number }) {
		const [row] = await insertRows(db(), 'companies', { name: body.name, sales_id: body.salesId }, undefined);
		return { id: row!.id };
	},
	async createNotes(body: { contactId: number; salesId: number; notes: { text: string; date?: string; status?: string }[] }) {
		if (!body.notes?.length) return {};
		await insertRows(db(), 'contact_notes', body.notes.map(({ text, date, status = 'cold' }) => ({ contact_id: body.contactId, sales_id: body.salesId, text, date, status })), undefined);
		return {};
	},
	async createContact(body: { first_name: string; last_name: string; title?: string; company_id?: number | null; sales_id: number; notes?: { text: string; date?: string; status?: string }[] }) {
		const now = new Date().toISOString();
		const [row] = await insertRows(db(), 'contacts', { first_name: body.first_name, last_name: body.last_name, title: body.title ?? '', company_id: body.company_id ?? null, sales_id: body.sales_id, first_seen: now, last_seen: now, has_newsletter: false, tags: [], gender: 'unknown', status: 'cold', background: '', email_jsonb: [], phone_jsonb: [] }, undefined);
		await ACTIONS.createNotes!({ contactId: row!.id, salesId: body.sales_id, notes: body.notes ?? [] });
		return { id: row!.id };
	},
};

export default async function e2e(ctx: EndpointHttpContext<{ action: string }>) {
	if (process.env.ATOMIC_E2E !== '1') return new Response('Not found', { status: 404 });
	const action = ACTIONS[ctx.params.action];
	if (!action) return new Response('Not found', { status: 404 });
	try {
		return json((await action(await bodyOf(ctx.request))) ?? {});
	} catch (error) {
		return errorResponse(error);
	}
}
