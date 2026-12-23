// Copies a Postgres database of the same version into a SQLite file made by sqlite-create.mjs, replacing what it holds:
// node scripts/sqlite-copy.mjs postgresql://… umami.db
import Database from 'better-sqlite3';
import pg from 'pg';

const [, , from, file] = process.argv;
if (!from || !file) throw new Error('Name the Postgres database and the SQLite file.');
// A `timestamp` is UTC here, not this machine's time.
pg.types.setTypeParser(pg.types.builtins.TIMESTAMP, (text) => new Date(`${text.replace(' ', 'T')}Z`));
const source = new pg.Client(from);
await source.connect();
const db = new Database(file, { fileMustExist: true });

// As Prisma's SQLite adapter stores each kind.
const stored = (value) => {
	if (value instanceof Date) return value.toISOString().replace('Z', '+00:00');
	if (Buffer.isBuffer(value)) return value;
	if (typeof value === 'boolean') return Number(value);
	return typeof value === 'object' && value ? JSON.stringify(value) : value;
};
const tables = db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all();
for (const { name } of tables) {
	const columns = db.pragma(`table_info("${name}")`).map((column) => column.name);
	const insert = db.prepare(
		`insert into "${name}" (${columns.map((one) => `"${one}"`)}) values (${columns.map(() => '?')})`,
	);
	db.prepare(`delete from "${name}"`).run();
	await source.query('begin');
	await source.query(`declare rows no scroll cursor for select ${columns.map((one) => `"${one}"`)} from "${name}"`);
	let count = 0;
	for (;;) {
		const { rows } = await source.query('fetch 5000 from rows');
		if (!rows.length) break;
		db.transaction(() => rows.forEach((row) => insert.run(columns.map((one) => stored(row[one])))))();
		count += rows.length;
	}
	await source.query('commit');
	if (count) console.log(name, count);
}
db.close();
await source.end();
