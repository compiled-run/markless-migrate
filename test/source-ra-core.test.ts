import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { scanSource } from '../src/source/index.ts';
import { view } from './source/view.ts';

// An ra-core admin (react-admin's headless core): its pages are `<Resource>` props, not `<Route>` elements, custom
// routes name their path through a static property set in another module, and with no router around it ra-core
// mounts its own hash router. Stories and tests that render routes of their own are not the app's routes.
test('an ra-core admin lists every resource page, its custom routes and its login page, hash-routed and behind its auth guard', async () => {
	const facts = await scanSource(join(import.meta.dirname, 'source-fixtures', 'ra-core'));
	const seen = view(facts);
	assert.equal(facts.routing, 'hash');
	assert.deepEqual(seen.routes, [
		'page / auth=signed-in src/App.tsx:14',
		'page /authors auth=signed-in src/App.tsx:22',
		'page /authors/:id/reviews/:reviewId auth=signed-in src/App.tsx:23',
		'page /authors/:id/show auth=signed-in src/App.tsx:22',
		'page /books auth=signed-in src/App.tsx:21',
		'page /books/:id auth=signed-in src/App.tsx:21',
		'page /books/:id/show auth=signed-in src/App.tsx:21',
		'page /books/create auth=signed-in src/App.tsx:21',
		'page /books/import auth=signed-in src/App.tsx:21',
		'page /login src/App.tsx:14',
		'page /profile auth=signed-in src/App.tsx:19',
		'page /register src/App.tsx:16',
	]);
	assert.deepEqual(seen.guards, [
		'signed-in <Admin requireAuth> routes=/,/profile,/books,/books/create,/books/:id,/books/:id/show,/books/import,/authors,/authors/:id/show,/authors/:id/reviews/:reviewId login=/login src/App.tsx:14',
	]);
});
