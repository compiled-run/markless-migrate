// `#db` for TEST_D1=1 (vite.config.ts): an empty D1 in memory, run by workerd as Cloudflare runs it, with D1's own limits.
import { getPlatformProxy } from 'wrangler';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { D1_VERSION_DDL, D1Db, type D1Binding } from '../server/db-d1.ts';
import type { Db } from '../server/db.ts';

const dir = mkdtempSync(join(tmpdir(), 'atomic-d1-'));
const configPath = join(dir, 'wrangler.json');
writeFileSync(configPath, JSON.stringify({ name: 'atomic-crm-test', compatibility_date: '2026-10-23', d1_databases: [{ binding: 'DB', database_name: 'test', database_id: 'test' }] }));
const proxy = await getPlatformProxy<{ DB: D1Binding }>({ configPath, persist: false, remoteBindings: false });
const shared = new D1Db(proxy.env.DB);
await shared.exec(D1_VERSION_DDL);
shared.close = () => proxy.dispose();

export const db = (): Db => shared;
