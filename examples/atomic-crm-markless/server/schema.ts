// The port's one schema, written once and turned into each engine's DDL.
// Types: `id` (identity key), `int`, `bigint`, `text`, `bool`, `time` (a timestamp: timestamptz on Postgres, ISO 8601
// UTC text on SQLite, so string order is time order), `date` (`YYYY-MM-DD`), `json` (JSON text on both).
// Arrays of the original become join tables with a `position` column that keeps their order.
import type { Dialect } from './db.ts';

export type ColumnType = 'id' | 'int' | 'bigint' | 'text' | 'bool' | 'time' | 'date' | 'json' | 'blob';

export interface Column {
	readonly type: ColumnType;
	readonly notNull?: boolean;
	readonly default?: string;
	readonly references?: string;
	readonly onDelete?: 'cascade' | 'set null';
	readonly unique?: boolean;
	readonly primary?: boolean;
}

export type Table = Readonly<Record<string, Column>>;

const fk = (table: string, onDelete?: Column['onDelete']): Pick<Column, 'references' | 'onDelete'> => ({ references: table, ...(onDelete ? { onDelete } : {}) });

export const TABLES = {
	users: {
		id: { type: 'text', primary: true },
		email: { type: 'text', notNull: true, unique: true },
		password_hash: { type: 'text' },
		created_at: { type: 'time', notNull: true },
		last_sign_in_at: { type: 'time' },
	},
	sessions: {
		id: { type: 'text', primary: true },
		user_id: { type: 'text', notNull: true, ...fk('users', 'cascade') },
		created_at: { type: 'time', notNull: true },
		expires_at: { type: 'time', notNull: true },
	},
	auth_tokens: {
		id: { type: 'text', primary: true },
		user_id: { type: 'text', notNull: true, ...fk('users', 'cascade') },
		kind: { type: 'text', notNull: true },
		created_at: { type: 'time', notNull: true },
		expires_at: { type: 'time', notNull: true },
		used_at: { type: 'time' },
	},
	sent_emails: {
		id: { type: 'id' },
		to_address: { type: 'text', notNull: true },
		subject: { type: 'text', notNull: true },
		body: { type: 'text', notNull: true },
		created_at: { type: 'time', notNull: true },
	},
	sales: {
		id: { type: 'id' },
		first_name: { type: 'text', notNull: true },
		last_name: { type: 'text', notNull: true },
		email: { type: 'text', notNull: true },
		administrator: { type: 'bool', notNull: true },
		user_id: { type: 'text', notNull: true, unique: true, ...fk('users', 'cascade') },
		avatar: { type: 'json' },
		disabled: { type: 'bool', notNull: true, default: 'false' },
	},
	sale_emails: {
		sale_id: { type: 'bigint', notNull: true, ...fk('sales', 'cascade') },
		email: { type: 'text', notNull: true, unique: true },
		position: { type: 'int', notNull: true },
	},
	tags: {
		id: { type: 'id' },
		name: { type: 'text', notNull: true },
		color: { type: 'text', notNull: true },
	},
	companies: {
		id: { type: 'id' },
		created_at: { type: 'time', notNull: true },
		name: { type: 'text', notNull: true },
		sector: { type: 'text' },
		size: { type: 'int' },
		linkedin_url: { type: 'text' },
		website: { type: 'text' },
		phone_number: { type: 'text' },
		address: { type: 'text' },
		zipcode: { type: 'text' },
		city: { type: 'text' },
		state_abbr: { type: 'text' },
		sales_id: { type: 'bigint', ...fk('sales') },
		context_links: { type: 'json' },
		country: { type: 'text' },
		description: { type: 'text' },
		revenue: { type: 'text' },
		tax_identifier: { type: 'text' },
		logo: { type: 'json' },
		search_name: { type: 'text', notNull: true, default: "''" },
		search_text: { type: 'text', notNull: true, default: "''" },
	},
	contacts: {
		id: { type: 'id' },
		first_name: { type: 'text' },
		last_name: { type: 'text' },
		gender: { type: 'text' },
		title: { type: 'text' },
		background: { type: 'text' },
		avatar: { type: 'json' },
		first_seen: { type: 'time' },
		last_seen: { type: 'time' },
		has_newsletter: { type: 'bool' },
		status: { type: 'text' },
		company_id: { type: 'bigint', ...fk('companies', 'cascade') },
		sales_id: { type: 'bigint', ...fk('sales') },
		linkedin_url: { type: 'text' },
		email_jsonb: { type: 'json' },
		phone_jsonb: { type: 'json' },
		// The original's `contacts_summary.email_fts` / `phone_fts`: the addresses and numbers as one text, kept by the app.
		email_fts: { type: 'text' },
		phone_fts: { type: 'text' },
		search_name: { type: 'text', notNull: true, default: "''" },
		search_text: { type: 'text', notNull: true, default: "''" },
	},
	contact_tags: {
		contact_id: { type: 'bigint', notNull: true, ...fk('contacts', 'cascade') },
		tag_id: { type: 'bigint', notNull: true, ...fk('tags', 'cascade') },
		position: { type: 'int', notNull: true },
	},
	contact_notes: {
		id: { type: 'id' },
		contact_id: { type: 'bigint', notNull: true, ...fk('contacts', 'cascade') },
		text: { type: 'text' },
		date: { type: 'time' },
		sales_id: { type: 'bigint', ...fk('sales', 'cascade') },
		status: { type: 'text' },
		attachments: { type: 'json' },
		search_text: { type: 'text', notNull: true, default: "''" },
	},
	deals: {
		id: { type: 'id' },
		name: { type: 'text', notNull: true },
		company_id: { type: 'bigint', ...fk('companies', 'cascade') },
		stage: { type: 'text', notNull: true },
		description: { type: 'text' },
		amount: { type: 'bigint' },
		created_at: { type: 'time', notNull: true },
		updated_at: { type: 'time', notNull: true },
		archived_at: { type: 'time' },
		expected_closing_date: { type: 'date' },
		sales_id: { type: 'bigint', ...fk('sales') },
		index: { type: 'int' },
		search_name: { type: 'text', notNull: true, default: "''" },
		search_text: { type: 'text', notNull: true, default: "''" },
	},
	// No foreign key to contacts: the original's `deals.contact_ids` keeps the id of a deleted contact.
	deal_contacts: {
		deal_id: { type: 'bigint', notNull: true, ...fk('deals', 'cascade') },
		contact_id: { type: 'bigint', notNull: true },
		position: { type: 'int', notNull: true },
	},
	deal_categories: {
		deal_id: { type: 'bigint', notNull: true, ...fk('deals', 'cascade') },
		category: { type: 'text', notNull: true },
		position: { type: 'int', notNull: true },
	},
	deal_notes: {
		id: { type: 'id' },
		deal_id: { type: 'bigint', notNull: true, ...fk('deals', 'cascade') },
		type: { type: 'text' },
		text: { type: 'text' },
		date: { type: 'time' },
		sales_id: { type: 'bigint', ...fk('sales') },
		attachments: { type: 'json' },
		search_text: { type: 'text', notNull: true, default: "''" },
	},
	tasks: {
		id: { type: 'id' },
		contact_id: { type: 'bigint', notNull: true, ...fk('contacts', 'cascade') },
		type: { type: 'text' },
		text: { type: 'text' },
		due_date: { type: 'time' },
		done_date: { type: 'time' },
		sales_id: { type: 'bigint', ...fk('sales') },
		created_at: { type: 'time', notNull: true },
		search_text: { type: 'text', notNull: true, default: "''" },
	},
	configuration: {
		id: { type: 'int', primary: true },
		config: { type: 'json', notNull: true, default: "'{}'" },
	},
	favicons_excluded_domains: {
		id: { type: 'id' },
		domain: { type: 'text', notNull: true },
	},
	files: {
		id: { type: 'text', primary: true },
		content_type: { type: 'text', notNull: true },
		bytes: { type: 'blob', notNull: true },
		created_at: { type: 'time', notNull: true },
	},
} as const satisfies Record<string, Table>;

export type TableName = keyof typeof TABLES;

const INDEXES = [
	'create index if not exists contacts_company_idx on contacts (company_id)',
	'create index if not exists contacts_last_seen_idx on contacts (last_seen)',
	'create index if not exists contact_tags_contact_idx on contact_tags (contact_id)',
	'create index if not exists contact_tags_tag_idx on contact_tags (tag_id)',
	'create index if not exists contact_notes_contact_idx on contact_notes (contact_id)',
	'create index if not exists deals_company_idx on deals (company_id)',
	'create index if not exists deal_contacts_deal_idx on deal_contacts (deal_id)',
	'create index if not exists deal_contacts_contact_idx on deal_contacts (contact_id)',
	'create index if not exists deal_categories_deal_idx on deal_categories (deal_id)',
	'create index if not exists deal_notes_deal_idx on deal_notes (deal_id)',
	'create index if not exists tasks_contact_idx on tasks (contact_id)',
	'create index if not exists sessions_user_idx on sessions (user_id)',
];

function columnSql(name: string, c: Column, dialect: Dialect): string {
	const pg = dialect === 'postgres';
	if (c.type === 'id') return `"${name}" ${pg ? 'bigint generated by default as identity primary key' : 'integer primary key autoincrement'}`;
	const type = {
		int: pg ? 'integer' : 'integer',
		bigint: pg ? 'bigint' : 'integer',
		text: 'text',
		bool: pg ? 'boolean' : 'integer',
		time: pg ? 'timestamptz' : 'text',
		date: pg ? 'date' : 'text',
		json: 'text',
		blob: pg ? 'bytea' : 'blob',
	}[c.type];
	const parts = [`"${name}" ${type}`];
	if (c.primary) parts.push('primary key');
	if (c.notNull) parts.push('not null');
	if (c.unique) parts.push('unique');
	if (c.default !== undefined) parts.push(`default ${c.type === 'bool' && !pg ? (c.default === 'true' ? '1' : '0') : c.default}`);
	if (c.references) parts.push(`references "${c.references}" (id)${c.onDelete ? ` on delete ${c.onDelete}` : ''}`);
	return parts.join(' ');
}

/** The schema's DDL for one engine, every table and index created if missing. */
export function ddl(dialect: Dialect): string {
	const out: string[] = [];
	for (const [table, columns] of Object.entries(TABLES)) {
		const cols = Object.entries(columns as Table).map(([name, c]) => `\t${columnSql(name, c, dialect)}`);
		const extra = table === 'configuration' ? ',\n\tcheck (id = 1)' : table === 'deals' ? ",\n\tcheck (expected_closing_date between '1900-01-01' and '2900-12-31')" : '';
		out.push(`create table if not exists "${table}" (\n${cols.join(',\n')}${extra}\n);`);
	}
	out.push(...INDEXES.map((i) => `${i};`));
	return out.join('\n');
}

export const columnType = (table: TableName, column: string): ColumnType | undefined => (TABLES[table] as Table)[column]?.type;
