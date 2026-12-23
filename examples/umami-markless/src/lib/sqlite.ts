import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';

/**
 * The original runs on Postgres only. This port also runs on a SQLite file (DATABASE_URL=file:./umami.db): Prisma Client
 * covers the model queries, and this file runs the raw analytics queries, which are written for Postgres. It gives a
 * SQLite connection the Postgres functions they call and rewrites the syntax SQLite spells differently.
 */

export function isSqlite(url = process.env.DATABASE_URL) {
  return !!url?.startsWith('file:');
}

// Prisma Client's SQLite adapter stores a date as this text, which also sorts by time.
export function toStoredDate(date: Date) {
  return date.toISOString().replace('Z', '+00:00');
}

const STORED_DATE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}\+00:00$/;
// Marks a column of ours that holds JSON; made anew in each process, so stored text can never pass for it.
const JSON_MARK = `${randomUUID()}:`;

const formats = new Map<string, Intl.DateTimeFormat>();
const offsets = new Map<string, number>();
const HOUR = 3600000;

/** Milliseconds a timezone is ahead of UTC at a moment. Remembered per quarter hour, as no zone changes inside one. */
function zoneOffset(time: number, timezone: string) {
  if (timezone.toLowerCase() === 'utc') return 0;
  const quarter = Math.floor(time / (HOUR / 4));
  const key = `${timezone}|${quarter}`;
  let offset = offsets.get(key);
  if (offset === undefined) {
    let format = formats.get(timezone);
    if (!format) {
      format = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      });
      formats.set(timezone, format);
    }
    const start = quarter * (HOUR / 4);
    const part = Object.fromEntries(format.formatToParts(start).map(p => [p.type, +p.value]));
    offset =
      Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) - start;
    if (offsets.size > 100000) offsets.clear();
    offsets.set(key, offset);
  }
  return offset;
}

const local = (value: string, timezone: string) => {
  const time = Date.parse(value);
  return new Date(time + zoneOffset(time, timezone)).toISOString();
};

const truncated: Record<string, (iso: string) => string> = {
  minute: iso => `${iso.slice(0, 16)}:00Z`,
  hour: iso => `${iso.slice(0, 13)}:00:00Z`,
  day: iso => `${iso.slice(0, 10)}T00:00:00Z`,
  week: iso => {
    const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return day.toISOString().replace('.000', '');
  },
  month: iso => `${iso.slice(0, 7)}-01T00:00:00Z`,
  quarter: iso =>
    `${iso.slice(0, 5)}${String(Math.floor((+iso.slice(5, 7) - 1) / 3) * 3 + 1).padStart(2, '0')}-01T00:00:00Z`,
  year: iso => `${iso.slice(0, 4)}-01-01T00:00:00Z`,
};

const likes = new Map<string, RegExp>();

function likeMatcher(pattern: string) {
  let matcher = likes.get(pattern);
  if (!matcher) {
    let source = '';
    for (let i = 0; i < pattern.length; i++) {
      const char = pattern[i];
      if (char === '%') source += '[\\s\\S]*';
      else if (char === '_') source += '[\\s\\S]';
      else source += (char === '\\' ? (pattern[++i] ?? '') : char).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    }
    matcher = new RegExp(`^${source}$`, 'iu');
    if (likes.size > 500) likes.clear();
    likes.set(pattern, matcher);
  }
  return matcher;
}

const expressions = new Map<string, RegExp>();

function expression(pattern: string, flags: string) {
  const key = `${flags}/${pattern}`;
  let found = expressions.get(key);
  if (!found) {
    try {
      found = new RegExp(pattern, `${flags}u`);
    } catch {
      // Postgres accepts escapes that JavaScript refuses in its Unicode mode.
      found = new RegExp(pattern, flags);
    }
    if (expressions.size > 500) expressions.clear();
    expressions.set(key, found);
  }
  return found;
}

const sorted = (values: number[]) => values.sort((a, b) => a - b);
const collect = (state: { at: number; values: number[] }, at: number, value: number | null) => {
  state.at = at;
  if (value !== null) state.values.push(Number(value));
  return state;
};

function open(file: string) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  const define = (name: string, run: (...args: any[]) => unknown) =>
    db.function(name, { deterministic: true, varargs: false }, run as any);

  define('like', (pattern, value) =>
    pattern === null || value === null ? null : +likeMatcher(String(pattern)).test(String(value)),
  );
  define('regexp', (pattern, value) =>
    pattern === null || value === null ? null : +expression(String(pattern), 'i').test(String(value)),
  );
  define('regexp_replace', (value, pattern, to) =>
    value === null ? null : String(value).replace(expression(pattern, ''), to),
  );
  define('pg_trunc', (unit, value, timezone) =>
    value === null ? null : truncated[unit](local(value, timezone)),
  );
  define('pg_local', (value, timezone) =>
    value === null ? null : local(value, timezone).replace(/\.\d{3}Z$/, ''),
  );
  define('pg_date', (value, timezone) => (value === null ? null : local(value, timezone).slice(0, 10)));
  define('pg_weekly', (value, timezone) => {
    if (value === null) return null;
    const iso = local(value, timezone);
    return `${new Date(iso).getUTCDay()}:${iso.slice(11, 13)}`;
  });
  define('pg_hours', (value, timezone, hours) => {
    if (value === null) return null;
    const iso = local(value, timezone);
    return `${iso.slice(0, 10)} ${String(Math.floor(+iso.slice(11, 13) / hours) * hours).padStart(2, '0')}:00:00`;
  });
  define('pg_days', (later, earlier) =>
    later === null || earlier === null
      ? null
      : Math.round((Date.parse(later.slice(0, 10)) - Date.parse(earlier.slice(0, 10))) / (24 * HOUR)),
  );
  define('pg_ms', value => (value === null ? null : Date.parse(value)));
  define('pg_epoch', value => (value === null ? null : Date.parse(value) / 1000));
  define('pg_add', (value, interval) => {
    if (value === null) return null;
    const [, count, unit] = String(interval).match(/^(\d+) (second|minute|hour|day)s?$/) ?? [];
    if (!unit) throw new Error(`Unsupported interval: ${interval}`);
    const size = { second: 1000, minute: 60000, hour: HOUR, day: 24 * HOUR }[unit];
    return toStoredDate(new Date(Date.parse(value) + Number(count) * size));
  });
  // A stored decimal keeps four places in Postgres, also when it is turned into text.
  define('pg_decimal_text', value => (value === null ? null : Number(value).toFixed(4)));
  db.aggregate('percentile_cont', {
    start: () => ({ at: 0, values: [] }),
    step: collect as any,
    result: ({ at, values }: any) => {
      if (!values.length) return null;
      const place = at * (sorted(values).length - 1);
      const low = values[Math.floor(place)];
      return low + (values[Math.ceil(place)] - low) * (place % 1);
    },
  });
  db.aggregate('percentile_disc', {
    start: () => ({ at: 0, values: [] }),
    step: collect as any,
    result: ({ at, values }: any) =>
      values.length ? sorted(values)[Math.max(0, Math.ceil(at * values.length) - 1)] : null,
  });
  db.aggregate('pg_mode', {
    start: () => new Map(),
    step: (counts: Map<unknown, number>, value: unknown) => {
      if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
      return counts;
    },
    result: (counts: Map<unknown, number>) =>
      [...counts].sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0]?.[0] ?? null,
  } as any);
  return db;
}

type Connection = ReturnType<typeof open>;

const CONNECTION = 'umami-sqlite';

export function sqlite(): Connection {
  globalThis[CONNECTION] ??= open(process.env.DATABASE_URL.replace(/^file:/, '').split('?')[0]);
  return globalThis[CONNECTION];
}

const translations = new Map<string, string>();

/** The Postgres text of one of the original's queries, as SQLite reads it. */
export function toSqlite(query: string) {
  let sql = translations.get(query);
  if (sql !== undefined) return sql;

  sql = query
    .replace(/"[^"]*"|'[^']*'|::\w+(\[\])?/g, part => (part.startsWith('::') ? '' : part))
    .replace(/\bcross join lateral jsonb_array_elements_text\((.*)\) as array_item\(value\)/g, 'cross join json_each($1) as array_item')
    .replace(/\bjsonb_array_elements_text\((.*)\) as array_item\(value\)/g, 'json_each($1) as array_item')
    .replace(
      /select distinct on \((\w+)\)([\s\S]*?)\bfrom website_event([\s\S]*?)order by \1, ([^\n]*)\n/g,
      'select $2 from (select *, row_number() over (partition by $1 order by $4) as mk_rank from website_event$3) where mk_rank = 1\n',
    )
    .replace(/([\w.()]+) = any\(string_to_array\((\S+), ','\)\)/gi, "instr(',' || $2 || ',', ',' || $1 || ',') > 0")
    .replace(/= any\(([^()]*)\)/gi, 'in (select value from json_each($1))')
    .replace(/!= all\(([^()]*)\)/gi, 'not in (select value from json_each($1))')
    .replace(/!~\*/g, 'not regexp')
    .replace(/~\*/g, 'regexp')
    .replace(/\bilike\b/gi, 'like')
    .replace(/\bposition\((\S+) in (.*?)\) > 0/gi, 'instr($2, $1) > 0')
    .replace(/\b(percentile_\w+)\(([\d.]+)\) within group \(order by /g, '$1($2, ')
    .replace(/\bmode\(\) within group \(order by /g, 'pg_mode(')
    .replace(/\bextract\(epoch from \(([^()]+) - ((?:[^()]|\([^()]*\))+)\)\)/g, '((pg_ms($1) - pg_ms($2)) / 1000.0)')
    .replace(/\bextract\(epoch from (\w+\([\w.]+\)) - (\w+\([\w.]+\))\)/g, '((pg_ms($1) - pg_ms($2)) / 1000.0)')
    .replace(/\bextract\(epoch from ([\w.]+)\)/g, 'pg_epoch($1)')
    .replace(/\bcast\(([\w.]+) as varchar\)/g, 'pg_decimal_text($1)')
    .replace(/\barray_agg\(/g, `'${JSON_MARK}' || json_group_array(`)
    .replace(/\bbool_or\(/g, 'max(')
    .replace(/\bleast\(/g, 'min(')
    .replace(/\bgreatest\(/g, 'max(')
    .replace(/\bleft\((\w+), (\d+)\)/g, 'substr($1, 1, $2)')
    .replace(/\bdate_trunc\('minute', now\(\)\)/g, "strftime('%Y-%m-%dT%H:%M:00.000+00:00', 'now')")
    .replace(/\bnow\(\)/g, "strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')");

  if (translations.size > 1000) translations.clear();
  translations.set(query, sql);
  return sql;
}

function toParameter(value: unknown) {
  if (value === undefined) return null;
  if (value instanceof Date) return toStoredDate(value);
  if (typeof value === 'boolean') return +value;
  if (Array.isArray(value)) return JSON.stringify(value);
  return value;
}

function fromColumn(value: unknown, type: string | null) {
  if (type === 'BOOLEAN') return value === null ? null : !!value;
  if (typeof value !== 'string') return value;
  if (type === 'JSONB') return JSON.parse(value);
  if (value.length === 29 && STORED_DATE.test(value)) return new Date(value);
  return value.startsWith(JSON_MARK) ? JSON.parse(value.slice(JSON_MARK.length)) : value;
}

/** Runs a query written for Postgres, with its values in the order of its placeholders. */
export function runSqlite(query: string, values: unknown[] = []): any[] {
  const statement = sqlite().prepare(toSqlite(query));
  const parameters = values.map(toParameter);
  if (!statement.reader) {
    statement.run(...parameters);
    return [];
  }
  const types = Object.fromEntries(statement.columns().map(({ name, type }) => [name, type]));
  return statement.all(...parameters).map((row: Record<string, unknown>) => {
    for (const name in row) row[name] = fromColumn(row[name], types[name]);
    return row;
  });
}
