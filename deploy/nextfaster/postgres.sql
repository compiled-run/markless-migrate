-- The tables of the original's src/db/schema.ts (drizzle-kit push makes the same), then the rows of catalogue.mjs.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE TABLE collections (id serial PRIMARY KEY, name text NOT NULL, slug text NOT NULL);
CREATE TABLE categories (slug text PRIMARY KEY, name text NOT NULL, collection_id integer NOT NULL REFERENCES collections(id) ON DELETE CASCADE, image_url text);
CREATE TABLE subcollections (id serial PRIMARY KEY, name text NOT NULL, category_slug text NOT NULL REFERENCES categories(slug) ON DELETE CASCADE);
CREATE TABLE subcategories (slug text PRIMARY KEY, name text NOT NULL, subcollection_id integer NOT NULL REFERENCES subcollections(id) ON DELETE CASCADE, image_url text);
CREATE TABLE products (slug text PRIMARY KEY, name text NOT NULL, description text NOT NULL, price numeric NOT NULL, subcategory_slug text NOT NULL REFERENCES subcategories(slug) ON DELETE CASCADE, image_url text);
CREATE TABLE users (id serial PRIMARY KEY, username varchar(100) NOT NULL UNIQUE, password_hash text NOT NULL, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now());
\copy collections FROM 'collections.tsv'
\copy categories FROM 'categories.tsv'
\copy subcollections FROM 'subcollections.tsv'
\copy subcategories FROM 'subcategories.tsv'
\copy products FROM 'products.tsv'
SELECT setval('collections_id_seq', (SELECT max(id) FROM collections)), setval('subcollections_id_seq', (SELECT max(id) FROM subcollections));
CREATE INDEX categories_collection_id_idx ON categories (collection_id);
CREATE INDEX subcollections_category_slug_idx ON subcollections (category_slug);
CREATE INDEX subcategories_subcollection_id_idx ON subcategories (subcollection_id);
CREATE INDEX name_search_index ON products USING gin (to_tsvector('english', name));
CREATE INDEX name_trgm_index ON products USING gin (name gin_trgm_ops);
CREATE INDEX products_subcategory_slug_idx ON products (subcategory_slug);
ANALYZE;
