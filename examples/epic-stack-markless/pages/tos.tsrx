import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Layout } from '../components/layout.tsrx';
import { answer } from '../lib/answer.ts';
import { load } from '../lib/load.ts';

/** The original's app/routes/_marketing/tos.tsx. */
export default function Tos({ url, http }: PageProps) @{
	const page = computed(async () => load('root', url));
	if (page.status !== 200 || page.cookies.length) answer(http, page);

	@try {
		<Layout root={page.root}>
			<div>Terms of service</div>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
