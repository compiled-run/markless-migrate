import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultEnv, type SideEnv, type StorageState } from '../src/check/browser.ts';
import { destructiveEnv } from '../src/check/journeys.ts';
import { servesWhileChecked } from '../src/switch/state.ts';

test('a route checked with a query is served by the new app while it is checked, whatever the query', () => {
	const serves = servesWhileChecked('/orders?page=2', ['/help']);
	assert.equal(serves('/orders'), true);
	assert.equal(serves('/orders?page=3'), true);
	assert.equal(serves('/help'), true, 'a switched route is too');
	assert.equal(serves('/orders/7'), false);
	assert.equal(servesWhileChecked('/orders')('/orders'), true);
	assert.equal(servesWhileChecked('/orders/:id')('/orders/7'), true);
});

const state = (value: string): StorageState => ({ cookies: [{ name: 'sid', value, domain: 'localhost', path: '/', expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' }], origins: [] });
/** The new side's environment with a front door to the old one, and how often each was signed in to. */
const sides = (oldOrigin: string, newOrigin: string) => {
	const count = { old: 0, new: 0 };
	const env: SideEnv = {
		...defaultEnv(newOrigin),
		sendWrites: true,
		storageState: state('role-new'),
		signIn: async () => state(`new-${++count.new}`),
		frontDoor: { old: oldOrigin, serves: () => true, storageState: state('role-old'), signIn: async () => state(`old-${++count.old}`) },
	};
	return { env, count };
};

test('a session-ending journey signs in to the front door only where that session can be used', async () => {
	const local = sides('http://localhost:3000', 'http://localhost:3001');
	const own = await destructiveEnv(local.env);
	assert.deepEqual(local.count, { old: 0, new: 1 }, 'on one host the new side cookies win, so an old sign-in would only stay behind');
	assert.equal(own.storageState?.cookies[0]?.value, 'new-1');
	const apart = sides('https://old.example.test', 'https://new.example.test');
	await destructiveEnv(apart.env);
	assert.deepEqual(apart.count, { old: 1, new: 1 });
});
