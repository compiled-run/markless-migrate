import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Connection, LastConnection } from '../../../components/connection.tsrx';
import { GitHubButton } from '../../../components/github-button.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { SettingsLayout } from '../../../components/settings-layout.tsrx';
import { answer } from '../../../lib/answer.ts';
import { onAgain } from '../../../lib/again.ts';
import { load } from '../../../lib/load.ts';

/** The original's app/routes/settings/profile/connections.tsx. */
export default function Connections({ url, http }: PageProps) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('connections', url);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);

	@try {
		<Layout root={page.root}>
			<SettingsLayout username={page.root.user?.username ?? ''} crumb="Connections" crumbIcon="link-2" crumbPath="/settings/profile/connections">
				<div class="mx-auto max-w-md" attach={() => onAgain(() => reloads++)}>
					@if (page.data?.connections.length) {
						<div class="flex flex-col gap-2">
							<p>Here are your current connections:</p>
							<ul class="flex flex-col gap-4">
								@if (page.data.canDeleteConnections) {
									@for (const c of page.data.connections; key c.id) {
										<li><Connection id={c.id} link={c.link} displayName={c.displayName} since={c.createdAtFormatted} /></li>
									}
								} @else {
									@for (const c of page.data.connections; key c.id) {
										<li><LastConnection link={c.link} displayName={c.displayName} since={c.createdAtFormatted} /></li>
									}
								}
							</ul>
						</div>
					} @else {
						<p>You don't have any connections yet.</p>
					}
					<div class="border-border mt-5 flex flex-col gap-5 border-t-2 border-b-2 py-3">
						<GitHubButton type="Connect" redirectTo="" />
					</div>
				</div>
			</SettingsLayout>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
