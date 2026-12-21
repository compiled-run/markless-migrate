// What each PostgREST resource the front end reads is, in portable SQL: the tables, and the original's views
// (contacts_summary, companies_summary, activity_log, init_state) as joins and correlated counts. Arrays of the
// original (contacts.tags, deals.contact_ids, deals.categories, sales.secondary_emails) are join tables, read in one
// extra query per page of rows and filtered with EXISTS.
import type { ColumnType, TableName } from './schema.ts';

export interface ColumnDef {
	/** SQL over the resource's FROM clause (the main table is `t`). */
	readonly sql: string;
	readonly type: ColumnType | 'count' | 'float';
}

export interface ArrayDef {
	readonly table: string;
	readonly key: string;
	readonly value: string;
	readonly type: 'bigint' | 'text';
}

export interface Resource {
	readonly from: string;
	readonly columns: Readonly<Record<string, ColumnDef>>;
	readonly arrays?: Readonly<Record<string, ArrayDef>>;
	/** The table writes go to. */
	readonly table?: TableName;
	/** Columns `select=*` leaves out (the app's own search columns). */
	readonly hidden?: readonly string[];
}

const plain = (table: TableName, columns: Record<string, ColumnType>, hidden: string[] = []): Record<string, ColumnDef> =>
	Object.fromEntries(Object.entries(columns).map(([name, type]) => [name, { sql: `t."${name}"`, type }]));

const COMPANY: Record<string, ColumnType> = {
	id: 'id', created_at: 'time', name: 'text', sector: 'text', size: 'int', linkedin_url: 'text', website: 'text',
	phone_number: 'text', address: 'text', zipcode: 'text', city: 'text', state_abbr: 'text', sales_id: 'bigint',
	context_links: 'json', country: 'text', description: 'text', revenue: 'text', tax_identifier: 'text', logo: 'json',
};
const CONTACT: Record<string, ColumnType> = {
	id: 'id', first_name: 'text', last_name: 'text', gender: 'text', title: 'text', background: 'text', avatar: 'json',
	first_seen: 'time', last_seen: 'time', has_newsletter: 'bool', status: 'text', company_id: 'bigint', sales_id: 'bigint',
	linkedin_url: 'text', email_jsonb: 'json', phone_jsonb: 'json',
};
const DEAL: Record<string, ColumnType> = {
	id: 'id', name: 'text', company_id: 'bigint', stage: 'text', description: 'text', amount: 'bigint', created_at: 'time',
	updated_at: 'time', archived_at: 'time', expected_closing_date: 'date', sales_id: 'bigint', index: 'int',
};
const CONTACT_NOTE: Record<string, ColumnType> = { id: 'id', contact_id: 'bigint', text: 'text', date: 'time', sales_id: 'bigint', status: 'text', attachments: 'json' };
const DEAL_NOTE: Record<string, ColumnType> = { id: 'id', deal_id: 'bigint', type: 'text', text: 'text', date: 'time', sales_id: 'bigint', attachments: 'json' };
const TASK: Record<string, ColumnType> = { id: 'id', contact_id: 'bigint', type: 'text', text: 'text', due_date: 'time', done_date: 'time', sales_id: 'bigint', created_at: 'time' };
const SALE: Record<string, ColumnType> = { id: 'id', first_name: 'text', last_name: 'text', email: 'text', administrator: 'bool', user_id: 'text', avatar: 'json', disabled: 'bool' };

const TAGS_ARRAY: ArrayDef = { table: 'contact_tags', key: 'contact_id', value: 'tag_id', type: 'bigint' };
const DEAL_ARRAYS: Record<string, ArrayDef> = {
	contact_ids: { table: 'deal_contacts', key: 'deal_id', value: 'contact_id', type: 'bigint' },
	categories: { table: 'deal_categories', key: 'deal_id', value: 'category', type: 'text' },
};
const SALE_ARRAYS: Record<string, ArrayDef> = { secondary_emails: { table: 'sale_emails', key: 'sale_id', value: 'email', type: 'text' } };

const openTasks = `(select count(*) from tasks tk where tk.contact_id = t.id and tk.done_date is null)`;

export const RESOURCES: Readonly<Record<string, Resource>> = {
	companies: { from: 'companies t', columns: plain('companies', COMPANY), table: 'companies' },
	companies_summary: {
		from: 'companies t',
		table: 'companies',
		columns: {
			...plain('companies', COMPANY),
			nb_deals: { sql: '(select count(*) from deals d where d.company_id = t.id)', type: 'count' },
			nb_contacts: { sql: '(select count(*) from contacts c where c.company_id = t.id)', type: 'count' },
		},
	},
	contacts: { from: 'contacts t', columns: plain('contacts', CONTACT), arrays: { tags: TAGS_ARRAY }, table: 'contacts' },
	contacts_summary: {
		from: 'contacts t left join companies co on co.id = t.company_id',
		table: 'contacts',
		arrays: { tags: TAGS_ARRAY },
		columns: {
			...plain('contacts', CONTACT),
			email_fts: { sql: 't.email_fts', type: 'text' },
			phone_fts: { sql: 't.phone_fts', type: 'text' },
			company_name: { sql: 'co.name', type: 'text' },
			nb_tasks: { sql: openTasks, type: 'count' },
		},
	},
	contact_notes: { from: 'contact_notes t', columns: plain('contact_notes', CONTACT_NOTE), table: 'contact_notes' },
	deals: { from: 'deals t', columns: plain('deals', DEAL), arrays: DEAL_ARRAYS, table: 'deals' },
	deal_notes: { from: 'deal_notes t', columns: plain('deal_notes', DEAL_NOTE), table: 'deal_notes' },
	tasks: { from: 'tasks t', columns: plain('tasks', TASK), table: 'tasks' },
	tags: { from: 'tags t', columns: plain('tags', { id: 'id', name: 'text', color: 'text' }), table: 'tags' },
	sales: { from: 'sales t', columns: plain('sales', SALE), arrays: SALE_ARRAYS, table: 'sales' },
	configuration: { from: 'configuration t', columns: plain('configuration', { id: 'int', config: 'json' }), table: 'configuration' },
	favicons_excluded_domains: { from: 'favicons_excluded_domains t', columns: plain('favicons_excluded_domains', { id: 'id', domain: 'text' }), table: 'favicons_excluded_domains' },
	// The original's activity_log view: one row per created company, contact, contact note, deal and deal note. The
	// rows themselves (`company`, `contact`, ...) are attached after the page of ids is read (activity.ts).
	activity_log: {
		from: `(
			select 'company.' || id || '.created' as id, 'company.created' as type, created_at as date, id as company_id, sales_id, id as ref_id from companies
			union all select 'contact.' || id || '.created', 'contact.created', first_seen, company_id, sales_id, id from contacts
			union all select 'contactNote.' || n.id || '.created', 'contactNote.created', n.date, c.company_id, n.sales_id, n.id from contact_notes n left join contacts c on c.id = n.contact_id
			union all select 'deal.' || id || '.created', 'deal.created', created_at, company_id, sales_id, id from deals
			union all select 'dealNote.' || n.id || '.created', 'dealNote.created', n.date, d.company_id, n.sales_id, n.id from deal_notes n left join deals d on d.id = n.deal_id
		) t`,
		columns: {
			id: { sql: 't.id', type: 'text' },
			type: { sql: 't.type', type: 'text' },
			date: { sql: 't.date', type: 'time' },
			company_id: { sql: 't.company_id', type: 'bigint' },
			sales_id: { sql: 't.sales_id', type: 'bigint' },
			ref_id: { sql: 't.ref_id', type: 'bigint' },
		},
		hidden: ['ref_id'],
	},
	init_state: { from: '(select count(*) as is_initialized from (select id from sales limit 1) s) t', columns: { is_initialized: { sql: 't.is_initialized', type: 'count' } } },
};
