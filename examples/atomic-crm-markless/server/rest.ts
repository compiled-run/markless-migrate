// The one translator from the PostgREST grammar to portable SQL: the same SQL text runs on Postgres and SQLite.
// Differences the two engines would otherwise show are written out: NULLS FIRST/LAST in every sort, `lower()` on both
// sides of ILIKE, booleans and times as parameters in one form, and `id` as the last sort key so ties come back in one
// order on both.
import type { Db, Param, Row } from './db.ts';
import { listValues, parseQuery, QueryError, type Condition, type Query } from './postgrest.ts';
import { RESOURCES, type ColumnDef, type Resource } from './resources.ts';

export { QueryError };

export function resourceOf(name: string): Resource {
	const r = RESOURCES[name];
	if (!r) throw Object.assign(new QueryError(`unknown resource ${name}`), { status: 404 });
	return r;
}

/** A filter value as a parameter of the column's type. */
export function param(def: ColumnDef | { type: 'bigint' | 'text' }, raw: string): Param {
	switch (def.type) {
		case 'id':
		case 'int':
		case 'bigint':
		case 'count':
		case 'float': {
			const n = Number(raw);
			if (!Number.isFinite(n)) throw new QueryError(`"${raw}" is not a number`);
			return n;
		}
		case 'bool':
			return raw === 'true' || raw === 't' || raw === '1';
		case 'time': {
			const d = new Date(raw);
			return Number.isNaN(d.valueOf()) ? raw : d.toISOString();
		}
		default:
			return raw;
	}
}

/** The values of an `in (...)`: numbers written out, as D1 takes 100 parameters in a statement and a list may be longer. */
const inList = (values: readonly Param[], params: Param[]): string =>
	values
		.map((v) => {
			if (typeof v === 'number') return String(v);
			params.push(v);
			return '?';
		})
		.join(', ');

/** `expr like pattern`. D1 takes patterns up to 50 bytes: a longer one that only asks for a text anywhere is asked for as that. */
export function likeSql(db: Pick<Db, 'dialect'>, expr: string, pattern: string, given = '?'): { sql: string; param: string } {
	const text = /^%([^%_]+)%$/.exec(pattern)?.[1];
	if (db.dialect === 'sqlite' && text && new TextEncoder().encode(pattern).length > 50) return { sql: `instr(lower(${expr}), lower(?)) > 0`, param: text };
	return { sql: `${expr} like ${given}`, param: pattern };
}

const COMPARE = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;

function conditionSql(db: Db, r: Resource, c: Condition, params: Param[]): string {
	if (c.kind === 'group') {
		const parts = c.items.map((i) => conditionSql(db, r, i, params));
		const joined = parts.length ? `(${parts.join(c.op === 'or' ? ' or ' : ' and ')})` : c.op === 'or' ? '(1=0)' : '(1=1)';
		return c.not ? `not ${joined}` : joined;
	}
	const array = r.arrays?.[c.column];
	let sql: string;
	if (array) {
		const values = listValues(c.value).map((v) => param({ type: array.type }, v));
		const sub = (extra: string) => `select 1 from ${array.table} a where a.${array.key} = t.id${extra}`;
		if (c.op === 'ov') {
			sql = values.length ? `exists (${sub(` and a.${array.value} in (${inList(values, params)})`)})` : '1=0';
		} else if (c.op === 'cs') {
			// Every value is in the row's array.
			sql = values.length ? `(select count(distinct a.${array.value}) from ${array.table} a where a.${array.key} = t.id and a.${array.value} in (${inList(values, params)})) = ${values.length}` : '1=1';
		} else if (c.op === 'cd') {
			sql = `not exists (${sub(values.length ? ` and a.${array.value} not in (${inList(values, params)})` : '')})`;
		} else if (c.op === 'is' && c.value === 'null') sql = '1=0';
		else throw new QueryError(`${c.op} is not supported on the array ${c.column}`);
		return c.not ? `not (${sql})` : sql;
	}
	const def = r.columns[c.column];
	if (!def) throw new QueryError(`unknown column ${c.column}`);
	switch (c.op) {
		case 'eq':
		case 'neq':
		case 'gt':
		case 'gte':
		case 'lt':
		case 'lte':
			sql = `${def.sql} ${COMPARE[c.op]} ?`;
			params.push(param(def, c.value));
			break;
		case 'like':
			sql = `${def.sql} like ?`;
			params.push(c.value.replace(/\*/g, '%'));
			break;
		case 'ilike': {
			const like = likeSql(db, `lower(${def.sql})`, c.value.replace(/\*/g, '%'), 'lower(?)');
			sql = like.sql;
			params.push(like.param);
			break;
		}
		case 'in': {
			const values = listValues(c.value).map((v) => param(def, v));
			sql = values.length ? `${def.sql} in (${inList(values, params)})` : '1=0';
			break;
		}
		case 'is':
			if (c.value === 'null') sql = `${def.sql} is null`;
			else if (c.value === 'true' || c.value === 'false') {
				sql = `${def.sql} = ?`;
				params.push(c.value === 'true');
			} else throw new QueryError(`is.${c.value} is not supported`);
			break;
		default:
			throw new QueryError(`${c.op} is not supported on ${c.column}`);
	}
	return c.not ? `not (${sql})` : sql;
}

export function whereSql(db: Db, r: Resource, where: readonly Condition[], params: Param[]): string {
	return where.length ? ` where ${where.map((c) => conditionSql(db, r, c, params)).join(' and ')}` : '';
}

function orderSql(r: Resource, q: Query): string {
	const terms = q.order
		.filter((o) => r.columns[o.column])
		.map((o) => `${r.columns[o.column]!.sql} ${o.desc ? 'desc' : 'asc'} nulls ${o.nulls}`);
	if (r.columns.id && !q.order.some((o) => o.column === 'id')) terms.push(`${r.columns.id.sql} asc`);
	return terms.length ? ` order by ${terms.join(', ')}` : '';
}

/** A timestamp as PostgREST writes a timestamptz: `2026-12-18T10:34:16.27+00:00` (fraction without trailing zeros). */
export function pgTime(value: string | Date): string {
	const iso = new Date(value).toISOString();
	const [whole, ms] = [iso.slice(0, 19), iso.slice(20, 23).replace(/0+$/, '')];
	return `${whole}${ms ? `.${ms}` : ''}+00:00`;
}

/** A row of the database as the front end reads it: booleans as booleans, JSON parsed, times in ISO 8601. */
export function shapeRow(r: Resource, row: Row): Row {
	const out: Row = {};
	for (const [name, value] of Object.entries(row)) {
		const def = r.columns[name];
		if (!def) {
			out[name] = value;
			continue;
		}
		if (value === null || value === undefined) out[name] = null;
		else if (def.type === 'bool') out[name] = value === true || value === 1 || value === '1' || value === 't';
		else if (def.type === 'json') out[name] = typeof value === 'string' ? JSON.parse(value) : value;
		else if (def.type === 'count' || def.type === 'id' || def.type === 'bigint' || def.type === 'int') out[name] = Number(value);
		else if (def.type === 'time') out[name] = pgTime(value as string);
		else out[name] = value;
	}
	return out;
}

type ArrayRow = { k: number; v: unknown };
function putArray(rows: Row[], name: string, type: 'bigint' | 'text', found: readonly ArrayRow[]): void {
	const byKey = new Map<number, unknown[]>();
	for (const f of found) {
		const list = byKey.get(Number(f.k)) ?? [];
		list.push(type === 'bigint' ? Number(f.v) : f.v);
		byKey.set(Number(f.k), list);
	}
	for (const row of rows) row[name] = byKey.get(row.id as number) ?? [];
}

async function attachArrays(db: Db, r: Resource, rows: Row[], wanted: (name: string) => boolean): Promise<void> {
	if (!r.arrays || !rows.length) return;
	const ids = rows.map((row) => Number(row.id));
	for (const [name, a] of Object.entries(r.arrays)) {
		if (!wanted(name)) continue;
		const found: ArrayRow[] = [];
		for (let i = 0; i < ids.length; i += 500) {
			const chunk = ids.slice(i, i + 500);
			found.push(...(await db.all<ArrayRow>(`select ${a.key} as k, ${a.value} as v from ${a.table} where ${a.key} in (${inList(chunk, [])}) order by ${a.key}, position`)));
		}
		putArray(rows, name, a.type, found);
	}
}

export interface ListResult {
	readonly rows: Row[];
	readonly total: number;
}

/** Reads a resource as PostgREST would answer `GET /rest/v1/<resource>?<query>`, with the exact count asked for. */
export async function list(db: Db, resource: string, search: URLSearchParams | string, options: { count?: boolean } = {}): Promise<ListResult> {
	const r = resourceOf(resource);
	const q = parseQuery(typeof search === 'string' ? new URLSearchParams(search) : search);
	const params: Param[] = [];
	const where = whereSql(db, r, q.where, params);
	const names = q.select === '*' ? Object.keys(r.columns).filter((c) => !r.hidden?.includes(c)) : q.select.filter((c) => r.columns[c]);
	if (q.select === '*' || q.select.includes('id')) {
		if (!names.includes('id') && r.columns.id) names.unshift('id');
	}
	const cols = names.map((n) => `${r.columns[n]!.sql} as "${n}"`).join(', ');
	const page = `${q.limit !== undefined ? ` limit ${q.limit}` : ''}${q.offset !== undefined ? `${q.limit === undefined ? ' limit -1' : ''} offset ${q.offset}` : ''}`;
	const wantedArray = (name: string) => q.select === '*' || q.select.includes(name);
	const read = `select ${cols} from ${r.from}${where}${orderSql(r, q)}${db.dialect === 'postgres' ? page.replace(' limit -1', ' limit all') : page}`;
	if (db.together) {
		// The rows, their arrays (by the same filter, as their ids are not known yet) and their count in one call.
		const arrays = Object.entries(r.arrays ?? {}).filter(([name]) => wantedArray(name));
		const [raw, counted, ...found] = await Promise.all([
			db.all(read, params),
			options.count && q.limit !== undefined ? db.get<{ n: number }>(`select count(*) as n from ${r.from}${where}`, params) : undefined,
			...arrays.map(([, a]) => db.all<ArrayRow>(`select a.${a.key} as k, a.${a.value} as v from ${a.table} a where a.${a.key} in (select t.id from ${r.from}${where}${page ? `${orderSql(r, q)}${page}` : ''}) order by a.${a.key}, a.position`, params)),
		]);
		const rows = raw.map((row) => shapeRow(r, row));
		arrays.forEach(([name, a], i) => putArray(rows, name, a.type, found[i]!));
		return { rows, total: counted ? Number(counted.n) : rows.length + (q.offset ?? 0) };
	}
	const raw = await db.all(read, params);
	const rows = raw.map((row) => shapeRow(r, row));
	await attachArrays(db, r, rows, wantedArray);
	let total = rows.length + (q.offset ?? 0);
	// A page that is not full ends the list: only a full one, or one past the end, needs the rows counted.
	const whole = (q.limit === undefined || rows.length < q.limit) && (rows.length > 0 || !q.offset);
	if (options.count && !whole) {
		const counted = await db.get<{ n: number }>(`select count(*) as n from ${r.from}${where}`, params);
		total = Number(counted?.n ?? 0);
	}
	return { rows, total };
}

/** The ids a filter matches, for writes (`PATCH`/`DELETE ?id=in.(...)`). */
export async function matchingIds(db: Db, resource: string, search: URLSearchParams): Promise<number[]> {
	const r = resourceOf(resource);
	const q = parseQuery(search);
	if (!q.where.length) throw new QueryError('a write needs a filter');
	const params: Param[] = [];
	const rows = await db.all<{ id: number }>(`select t.id as id from ${r.from}${whereSql(db, r, q.where, params)}`, params);
	return rows.map((row) => Number(row.id));
}

/** One row by id, shaped and with its arrays. */
export async function getById(db: Db, resource: string, id: number | string): Promise<Row | undefined> {
	const { rows } = await list(db, resource, new URLSearchParams({ id: `eq.${id}` }));
	return rows[0];
}

/** `Content-Range: 0-24/500`, as PostgREST answers a request with `Prefer: count=exact`. */
export function contentRange(offset: number, count: number, total: number): string {
	return count ? `${offset}-${offset + count - 1}/${total}` : `*/${total}`;
}
