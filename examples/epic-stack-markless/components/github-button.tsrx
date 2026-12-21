import sprite from '../assets/sprite.svg?url';
import { buttonClass, cn } from '../lib/ui.ts';

/**
 * The original's ProviderConnectionForm for GitHub. GitHub sign-in waits on the owner's ruling, so this port shows
 * the button, and its form posts to /auth/github, which the port does not answer.
 */
export function GitHubButton({ type }: { readonly type: string }) @{
	<form class="flex items-center justify-center gap-2" action="/auth/github" method="post">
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
