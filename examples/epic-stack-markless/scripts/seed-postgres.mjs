// Copies a seeded SQLite database (the original's prisma/data.db after `prisma db seed`) into a freshly migrated,
// empty Postgres database, row by row in insertion (rowid) order, so both databases hold the same users, notes and
// ids, and the Postgres insertion numbers ("seq") follow SQLite's rowids.
// Usage: DATABASE_URL=postgres://... node scripts/seed-postgres.mjs <seed.db>
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@epic-port/prisma-postgres';

const file = process.argv[2];
if (!file || !process.env.DATABASE_URL?.startsWith('postgres')) {
	console.error('usage: DATABASE_URL=postgres://... node scripts/seed-postgres.mjs <seed.db>');
	process.exit(1);
}
const sqlite = new DatabaseSync(file, { readOnly: true });
const prisma = new PrismaClient();
// Parents before children. Permission, Role and _PermissionToRole come from the migration itself.
const tables = ['User', 'Note', 'NoteImage', 'UserImage', 'Password', 'Session', 'Verification', 'Connection', 'Passkey', '_RoleToUser'];
const columns = await prisma.$queryRawUnsafe(
	`SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'`,
);
const typeOf = new Map(columns.map((c) => [`${c.table_name}.${c.column_name}`, c.data_type]));
const [{ count }] = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS count FROM "User"`);
if (count > 0) {
	console.error('the Postgres database already has users; give this script a freshly migrated one');
	process.exit(1);
}
for (const table of tables) {
	const rows = sqlite.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all();
	for (const row of rows) {
		const names = Object.keys(row);
		const values = names.map((name) => {
			const value = row[name];
			const type = typeOf.get(`${table}.${name}`);
			if (value === null) return null;
			if (type?.startsWith('timestamp')) return new Date(Number(value)).toISOString().slice(0, -1); // UTC, as Prisma reads a timestamp without a zone
			if (type === 'boolean') return Boolean(value);
			if (type === 'bigint') return BigInt(value);
			if (type === 'bytea') return Buffer.from(value);
			return value;
		});
		const placeholders = names.map((name, i) =>
			typeOf.get(`${table}.${name}`)?.startsWith('timestamp') ? `$${i + 1}::timestamp` : `$${i + 1}`,
		);
		await prisma.$executeRawUnsafe(
			`INSERT INTO "${table}" (${names.map((n) => `"${n}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
			...values,
		);
	}
	console.log(`${table}: ${rows.length}`);
}
await prisma.$disconnect();
