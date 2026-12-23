// Writes prisma/sqlite/schema.prisma from the original's Postgres schema: the same models, without the Postgres column types.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const source = readFileSync('prisma/schema.prisma', 'utf8');
const sqlite = source
	.replace('provider     = "postgresql"', 'provider     = "sqlite"')
	.replace('"../src/generated/prisma"', '"../../src/generated/prisma-sqlite"')
	.replace(/ @db\.\w+(\([\d, ]*\))?/g, '');
mkdirSync('prisma/sqlite', { recursive: true });
writeFileSync(
	'prisma/sqlite/schema.prisma',
	`// Written by scripts/sqlite-schema.mjs from ../schema.prisma.\n${sqlite}`,
);
