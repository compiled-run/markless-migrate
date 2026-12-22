import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import sprite from '../../../assets/sprite.svg?url';
import { GitHubButton } from '../../../components/github-button.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { SettingsLayout } from '../../../components/settings-layout.tsrx';
import { answer } from '../../../lib/answer.ts';
import { send } from '../../../lib/forms.ts';
import { onAgain } from '../../../lib/again.ts';
import { load } from '../../../lib/load.ts';
import { buttonClass } from '../../../lib/ui.ts';

/** The original's app/routes/settings/profile/connections.tsx. */
export default function Connections({ url, http }: PageProps) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('connections', url);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);
	let deleting = state('');
	let infoOpen = state(false);

	@try {
		<Layout root={page.root}>
			<SettingsLayout username={page.root.user?.username ?? ''} crumb="Connections" crumbIcon="link-2" crumbPath="/settings/profile/connections">
				<div class="mx-auto max-w-md" attach={() => onAgain(() => reloads++)}>
					@if (page.data?.connections.length) {
						<div class="flex flex-col gap-2">
							<p>Here are your current connections:</p>
							<ul class="flex flex-col gap-4">
								@for (const c of page.data.connections; key c.id) {
									<li>
										<div class="flex justify-between gap-2">
											<span class="inline-flex items-center gap-1.5">
												<svg class="size-[1em] inline self-center">
													<use href={`${sprite}#github-logo`} />
												</svg>
												<span>
													<a href={c.link ?? undefined} class="underline">{c.displayName}</a> ({c.createdAtFormatted})
												</span>
											</span>
											@if (page.data.canDeleteConnections) {
												<form
													method="post"
													action="/settings/profile/connections"
													onSubmit={async (event) => {
														event.preventDefault();
														deleting = c.id;
														try {
															await send(event.target as HTMLFormElement, event.submitter, { fetcher: true });
														} finally {
															deleting = '';
														}
													}}
												>
													<input name="connectionId" value={c.id} type="hidden" />
													<button
														data-slot="button"
														class={buttonClass('destructive', 'sm', 'flex justify-center gap-4')}
														name="intent"
														value="delete-connection"
														data-state="closed"
														data-slot-tooltip="tooltip-trigger"
														title="Disconnect this account"
													>
														<div>
															<svg class="size-[1em] inline self-center">
																<use href={`${sprite}#cross-1`} />
															</svg>
														</div>
													</button>
												</form>
											} @else {
												<button type="button" data-state={infoOpen ? 'instant-open' : 'closed'} onClick={() => (infoOpen = true)} title="You cannot delete your last connection unless you have a password.">
													<svg class="size-[1em] inline self-center">
														<use href={`${sprite}#question-mark-circled`} />
													</svg>
												</button>
											}
										</div>
									</li>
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
