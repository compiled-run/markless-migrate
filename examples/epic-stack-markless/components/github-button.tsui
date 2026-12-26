import sprite from '../assets/sprite.svg?url';
import { githubSignIn } from '../lib/github.ts';
import { buttonClass, cn } from '../lib/ui.ts';

/** The original's ProviderConnectionForm for GitHub (app/utils/connections.tsx): a form posting to /auth/github. */
export function GitHubButton({ type, redirectTo }: { readonly type: string; readonly redirectTo: string }) @{
	<form class="flex items-center justify-center gap-2" action="/auth/github"
		method="post"
		onSubmit={(event) => {
			event.preventDefault();
			return githubSignIn(event.target as HTMLFormElement);
		}}
	>
		@if (redirectTo) {
			<input type="hidden" name="redirectTo" value={redirectTo} />
		}
		<button data-slot="button" class={buttonClass(undefined, undefined, cn('flex justify-center gap-4', 'w-full'))} type="submit">
			<div>
				<span class="inline-flex items-center gap-1.5">
					<svg class="size-[1em] inline self-center">
						<use href={`${sprite}#github-logo`} />
					</svg>
					<span>{type} with {'GitHub'}</span>
				</span>
			</div>
		</button>
	</form>
}
