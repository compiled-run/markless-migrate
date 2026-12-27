import { shared, state } from '@markless/core';

/** The search box keeps its text from page to page, as the original's header does. */
export const searching = shared(
	() => {
		const box = state({ text: '', at: '' });
		return {
			...box,
			write(text: string, at: string) {
				box.text = text;
				box.at = at;
			},
		};
	},
	{ scope: 'app' },
);
