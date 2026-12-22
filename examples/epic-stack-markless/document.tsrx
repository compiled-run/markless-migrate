import type { Children } from '@markless/core';
import { Html, type HttpContext } from '@markless/router';
import appleTouchIcon from './assets/apple-touch-icon.png?url';
import favicon from './assets/favicon.svg?url';
import sprite from './assets/sprite.svg?url';
import './styles/tailwind.css';
import './styles/sonner.css';
import type { Head } from './server/head.ts';

/**
 * The original's root document (app/root.tsx `Document`): theme class, head links, the client hints check.
 * The original announces nothing when its data loads again after a save; `aria-live="off"` on the body tells Markless
 * the page owns its announcements, so it adds no "Updated" status region of its own.
 */
export default function Document({ children, http }: { readonly children?: Children; readonly http: HttpContext }) @{
	const head = (http.locals as { head?: Head }).head;
	const theme = head?.theme ?? 'light';
	const title = head?.title ?? 'Epic Notes';
	const description = head?.description;
	const hintsScript = head?.hintsScript ?? '';
	const allowIndexing = head?.allowIndexing ?? true;

	<Html lang="en" class={`${theme} h-full overflow-x-hidden`}>
		<head>
			<meta charset="utf-8" />
			<meta name="viewport" content="width=device-width,initial-scale=1" />
			@if (!allowIndexing) {
				<meta name="robots" content="noindex, nofollow" />
			}
			<title>{title}</title>
			@if (description) {
				<meta name="description" content={description} />
			}
			<link rel="preload" href={sprite} as="image" />
			<link rel="icon" href="/favicon.ico" sizes="48x48" />
			<link rel="icon" type="image/svg+xml" href={favicon} />
			<link rel="apple-touch-icon" href={appleTouchIcon} />
			<link rel="manifest" href="/site.webmanifest" crossorigin="use-credentials" />
			<script>{hintsScript}</script>
		</head>
		<body class="bg-background text-foreground" aria-live="off">
			{children}
			<section aria-label="Notifications alt+T" tabindex="-1" aria-live="polite" aria-relevant="additions text" aria-atomic="false"></section>
			<div role="progressbar" aria-hidden="true" class="fixed inset-x-0 top-0 z-50 h-[0.20rem] animate-pulse">
				<div class="bg-foreground h-full w-0 duration-500 ease-in-out transition-none"></div>
			</div>
		</body>
	</Html>
}
