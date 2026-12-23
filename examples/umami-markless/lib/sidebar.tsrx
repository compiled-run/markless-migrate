import { shared, state } from '@markless/core';

/** Whether the side menu is folded to its icons: for as long as the document lives, as in the original. */
export const sidebar = shared(() => {
	const box = state({ folded: false, tip: '', tipTop: 0 });
	return { ...box };
}, { scope: 'app' });
