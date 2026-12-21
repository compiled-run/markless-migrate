import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Layout } from '../components/layout.tsrx';
import { answer } from '../lib/answer.ts';
import { pageData } from '../server/page-data.ts';

/** The original's app/routes/_marketing/tos.tsx. */
export default function Tos({ url, http }: PageProps) @{
	const page = computed(async () => pageData('root', url));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);

	@try {
		<Layout root={page.root}>
			<div>Terms of service</div>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
