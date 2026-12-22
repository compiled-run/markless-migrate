import { shared, state } from '@markless/core';
import type { Visitor } from './api.ts';

/**
 * Who this browser is: the signed-in name and how many things are in the cart. No page is served with it, because every
 * visitor gets the same page: the header asks for it once (/api/visitor) and every page after that shows the same copy.
 */
export const visitor = shared(
	() => {
		const box = state({ status: 'unknown' as 'unknown' | 'guest' | 'member', name: '', count: 0 });
		return {
			...box,
			learn(now: Visitor) {
				box.status = now.name === null ? 'guest' : 'member';
				box.name = now.name ?? '';
				box.count = now.count;
			},
			counted(count: number) {
				box.count = count;
			},
		};
	},
	{ scope: 'app' },
);
