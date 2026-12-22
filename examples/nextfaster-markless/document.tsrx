import { computed, type Children } from '@markless/core';
import { Html } from '@markless/router';
import mono from './assets/GeistMono-Variable.woff2?url';
import sans from './assets/Geist-Variable.woff2?url';
import { headFor } from './server/head.ts';
import './styles/globals.css';
import './styles/sonner.css';

export default function Document({ url, children }: { readonly url: URL; readonly children?: Children }) @{
	const head = computed(async () => headFor(url.pathname));

	<Html lang="en" class="h-full">
		<head>
			<meta charset="utf-8" />
			<meta name="viewport" content="width=device-width, initial-scale=1" />
			@try {
				<title>{head.title}</title>
			} @catch {
				<title>NextFaster</title>
			}
			<link rel="preload" href={sans} as="font" type="font/woff2" crossorigin="anonymous" />
			<link rel="preload" href={mono} as="font" type="font/woff2" crossorigin="anonymous" />
			<link rel="icon" href="/favicon.ico" sizes="48x48" />
		</head>
		<body class="flex flex-col overflow-y-auto overflow-x-hidden antialiased">{children}</body>
	</Html>
}
