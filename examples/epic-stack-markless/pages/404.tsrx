import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ErrorBoundary } from '../components/error-boundary.tsrx';
import { Layout } from '../components/layout.tsrx';
import { answer } from '../lib/answer.ts';
import { pageData } from '../server/page-data.ts';
import { rootOnly } from '../server/loaders.ts';

/** The original's catch-all route (app/routes/$.tsx): a 404 naming the path. */
export default function NotFound({ url, http }: PageProps) @{
	const page = computed(async () => pageData(rootOnly, url));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);

	@try {
		<Layout root={page.root}>
			<ErrorBoundary status={404} message="Not found" pathname={url.pathname} />
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
