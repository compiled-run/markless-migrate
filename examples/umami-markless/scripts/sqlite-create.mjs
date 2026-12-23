// Creates an empty SQLite database with the original's first admin (admin / umami): node scripts/sqlite-create.mjs umami.db
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';

const file = process.argv[2];
if (!file) throw new Error('Name the file to create.');
if (existsSync(file)) throw new Error(`${file} exists.`);
const schema = execFileSync(
	'npx',
	[
		'prisma',
		'migrate',
		'diff',
		'--from-empty',
		'--to-schema',
		'prisma/sqlite/schema.prisma',
		'--script',
		'--config',
		'prisma/sqlite/prisma.config.ts',
	],
	{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
);
const db = new Database(file);
db.pragma('journal_mode = WAL');
db.exec(schema);
db.prepare('insert into user (user_id, username, role, password) values (?, ?, ?, ?)').run(
	'41e2b680-648e-4b09-bcd7-3e2b10c06264',
	'admin',
	'admin',
	'$2b$10$BUli0c.muyCW1ErNJc3jL.vFRFtFJWrT8/GcR4A.sUdCznaXiqFXa',
);
db.close();
