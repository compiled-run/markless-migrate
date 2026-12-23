import { shared, state } from '@markless/core';
import type { FormStep } from './definitions.ts';

/** The goal or funnel being written, in the page's one dialog for it. */
export const definitionForm = shared(() => {
	const form = state({ of: 'goals', website: '', id: '', name: '', description: '', window: '60', strict: false, steps: [] as readonly FormStep[], /** Pressed once: what is missing is told. */ tried: false });
	return form;
});
