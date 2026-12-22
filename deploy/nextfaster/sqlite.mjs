// Fills the port's SQLite file from the same rows as Postgres: node sqlite.mjs <catalogue folder> <file>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [folder, file] = process.argv.slice(2);
const db = new DatabaseSync(file);
db.exec(`PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA foreign_keys = OFF;
DROP TABLE IF EXISTS product_names;
${['products', 'subcategories', 'subcollections', 'categories', 'collections', 'users'].map((name) => `DROP TABLE IF EXISTS ${name};`).join('\n')}
CREATE TABLE collections (id INTEGER PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL);
CREATE TABLE categories (slug TEXT NOT NULL PRIMARY KEY, name TEXT NOT NULL, collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE, image_url TEXT);
CREATE TABLE subcollections (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category_slug TEXT NOT NULL REFERENCES categories(slug) ON DELETE CASCADE);
CREATE TABLE subcategories (slug TEXT NOT NULL PRIMARY KEY, name TEXT NOT NULL, subcollection_id INTEGER NOT NULL REFERENCES subcollections(id) ON DELETE CASCADE, image_url TEXT);
CREATE TABLE products (slug TEXT NOT NULL PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, price TEXT NOT NULL, subcategory_slug TEXT NOT NULL REFERENCES subcategories(slug) ON DELETE CASCADE, image_url TEXT);
CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
BEGIN;`);
for (const [table, width] of [['collections', 3], ['categories', 4], ['subcollections', 3], ['subcategories', 4], ['products', 6]]) {
	const insert = db.prepare(`INSERT INTO ${table} VALUES (${Array(width).fill('?').join(', ')})`);
	for (const line of readFileSync(join(folder, `${table}.tsv`), 'utf8').split('\n')) if (line) insert.run(...line.split('\t'));
}
db.exec(`CREATE INDEX categories_collection_id_idx ON categories (collection_id);
CREATE INDEX subcollections_category_slug_idx ON subcollections (category_slug);
CREATE INDEX subcategories_subcollection_id_idx ON subcategories (subcollection_id);
CREATE INDEX products_subcategory_slug_idx ON products (subcategory_slug);
CREATE INDEX products_name_idx ON products (name COLLATE NOCASE);
-- English word stems and prefixes, as Postgres's to_tsvector('english', name).
CREATE VIRTUAL TABLE product_names USING fts5(name, content='products', content_rowid='rowid', tokenize='porter unicode61', prefix='2 3 4');
INSERT INTO product_names (rowid, name) SELECT rowid, name FROM products;
COMMIT; ANALYZE;`);
db.close();
