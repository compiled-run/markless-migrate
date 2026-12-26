import { shared, state } from '@markless/core';
import type { Row } from './fields.ts';

/** The filter form being filled in, on a page or in a dialog: one at a time, so its parts need not hand it on. */
export const filterForm = shared(() => {
	const form = state({
		website: '',
		name: '',
		tab: 'fields',
		rows: [] as readonly Row[],
		match: 'all',
		segment: '',
		cohort: '',
		excluded: false,
		/** What this form offers: fields it leaves out, leaving out bounces, properties of events, or nothing but fields. */
		without: '',
		bounce: false,
		events: false,
		only: false,
		/** Filters of one property's own page: the event they are about, or the property every visit has to have. */
		event: '',
		scope: '',
		/** The segment or cohort being written: whether its dialog is open, which one, what a cohort did and when (`dateText` is a range of days of its own, in words). */
		writing: false,
		id: '',
		type: 'path',
		value: '',
		date: '30day',
		dateText: '',
		tried: false,
	});
	return form;
});
