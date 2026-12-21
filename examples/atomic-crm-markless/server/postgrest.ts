// The PostgREST query grammar the front end sends (what ra-data-postgrest builds, the original's data provider), parsed
// into a tree the SQL builder turns into portable SQL. Only what the app uses is accepted; anything else is a 400.
//   ?select=*  &col=op.value  &col=not.op.value  &or=(a.op.v,and(b.op.v,c.op.v))  &order=a.desc.nullslast,b.asc
//   &limit=25&offset=50
// Operators: eq neq gt gte lt lte like ilike in is cs cd ov.

export type Operator = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'ilike' | 'in' | 'is' | 'cs' | 'cd' | 'ov';

export type Condition =
	| { readonly kind: 'test'; readonly column: string; readonly op: Operator; readonly value: string; readonly not: boolean }
	| { readonly kind: 'group'; readonly op: 'and' | 'or'; readonly items: readonly Condition[]; readonly not: boolean };

export interface OrderTerm {
	readonly column: string;
	readonly desc: boolean;
	readonly nulls: 'first' | 'last';
}

export interface Query {
	readonly select: readonly string[] | '*';
	readonly where: readonly Condition[];
	readonly order: readonly OrderTerm[];
	readonly limit?: number;
	readonly offset?: number;
}

export class QueryError extends Error {
	readonly status = 400;
}

const OPERATORS = new Set<Operator>(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'in', 'is', 'cs', 'cd', 'ov']);
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'or', 'and', 'not.or', 'not.and', 'columns', 'on_conflict']);

/** Splits on commas that are not inside parentheses, braces or double quotes. */
export function splitTop(text: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let quoted = false;
	let start = 0;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i]!;
		if (ch === '"' && text[i - 1] !== '\\') quoted = !quoted;
		else if (!quoted && (ch === '(' || ch === '{')) depth++;
		else if (!quoted && (ch === ')' || ch === '}')) depth--;
		else if (!quoted && depth === 0 && ch === ',') {
			out.push(text.slice(start, i));
			start = i + 1;
		}
	}
	out.push(text.slice(start));
	return out.filter((s) => s !== '');
}

function test(column: string, expr: string): Condition {
	let not = false;
	let rest = expr;
	if (rest.startsWith('not.')) {
		not = true;
		rest = rest.slice(4);
	}
	const dot = rest.indexOf('.');
	const op = (dot < 0 ? rest : rest.slice(0, dot)) as Operator;
	if (!OPERATORS.has(op)) throw new QueryError(`unsupported operator "${op}" on ${column}`);
	return { kind: 'test', column, op, value: dot < 0 ? '' : rest.slice(dot + 1), not };
}

/** One item of a logic tree, `col.op.value` or `and(...)`, `not.or(...)`. */
function item(text: string): Condition {
	const logic = /^(not\.)?(and|or)\((.*)\)$/s.exec(text);
	if (logic) return { kind: 'group', op: logic[2] as 'and' | 'or', items: splitTop(logic[3]!).map(item), not: Boolean(logic[1]) };
	const dot = text.indexOf('.');
	if (dot < 0) throw new QueryError(`cannot read filter "${text}"`);
	return test(text.slice(0, dot), text.slice(dot + 1));
}

export function parseQuery(params: URLSearchParams): Query {
	const where: Condition[] = [];
	let select: Query['select'] = '*';
	let order: OrderTerm[] = [];
	let limit: number | undefined;
	let offset: number | undefined;
	for (const [key, value] of params) {
		if (key === 'select') {
			select = value === '*' || value === '' ? '*' : splitTop(value).map((c) => c.trim());
		} else if (key === 'order') {
			order = splitTop(value).map((term) => {
				const [column, ...mods] = term.split('.');
				const desc = mods.includes('desc');
				const nulls = mods.includes('nullsfirst') ? 'first' : mods.includes('nullslast') ? 'last' : desc ? 'first' : 'last';
				return { column: column!, desc, nulls };
			});
		} else if (key === 'limit') limit = Number(value);
		else if (key === 'offset') offset = Number(value);
		else if (key === 'or' || key === 'and' || key === 'not.or' || key === 'not.and') {
			const inner = /^\((.*)\)$/s.exec(value);
			if (!inner) throw new QueryError(`cannot read ${key}=${value}`);
			where.push({ kind: 'group', op: key.endsWith('or') ? 'or' : 'and', items: splitTop(inner[1]!).map(item), not: key.startsWith('not.') });
		} else if (!RESERVED.has(key)) where.push(test(key, value));
	}
	if (limit !== undefined && !(limit >= 0)) throw new QueryError('limit must be a number');
	if (offset !== undefined && !(offset >= 0)) throw new QueryError('offset must be a number');
	return { select, where, order, ...(limit !== undefined ? { limit } : {}), ...(offset !== undefined ? { offset } : {}) };
}

/** `{1,2}` or `{"a b",c}` (a PostgREST array literal) to its items; `(1,2)` for `in`. */
export function listValues(value: string): string[] {
	const inner = /^[{(](.*)[})]$/s.exec(value.trim());
	if (!inner) return value === '' ? [] : [value];
	return splitTop(inner[1]!).map((v) => {
		const t = v.trim();
		return t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1).replace(/\\(.)/g, '$1') : t;
	});
}
