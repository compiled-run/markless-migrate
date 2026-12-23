import { computed, state } from '@markless/core';
import { loadOffers } from '../lib/offers.ts';
import type { Offered as Offer } from '../server/pages/values.ts';
import { Combo } from './combo.tsrx';

const NONE: readonly Offer[] = [];

/** A page's path or an event's name, with those the site had in the page's range offered under it. */
export function ValueField({ label, website, type, value, onChange }: { label: string; website: string; type: string; value: string; onChange: (value: string) => void }) @{
	let find = state('');
	let touched = state(false);
	const offered = computed(async ({ signal }) => (touched ? await loadOffers({ website, of: 'value', name: type, find }, signal) : []));
	<div onFocusin={() => (touched = true)} onInput={(event: InputEvent) => (find = (event.target as HTMLInputElement).value)}>
		@try {
			<Offered label={label} value={value} offered={offered} onChange={onChange} />
		} @catch {
			<Offered label={label} value={value} offered={NONE} onChange={onChange} />
		}
	</div>
}

function Offered({ label, value, offered, onChange }: { label: string; value: string; offered: readonly Offer[]; onChange: (value: string) => void }) @{
	const options = computed(() => [...new Set([value, ...offered.map((one) => one.text)].filter(Boolean))]);
	<Combo label={label} value={value} options={options} placeholder="Select an item" onChange={onChange} />
}
