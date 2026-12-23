import { computed, type Children } from '@markless/core';
import { Html } from '@markless/router';
import mono from './assets/GeistMono-Variable.woff2?url';
import sans from './assets/Geist-Variable.woff2?url';
import { headFor } from './server/head.ts';
import './styles/globals.css';
import './styles/sonner.css';

export default function Document({ url, children }: { readonly url: URL; readonly children?: Children }) @{
	const head = computed(async () => headFor(url));

	<Html lang="en" class="h-full">
		<head>
			<meta charset="utf-8" />
			<meta name="viewport" content="width=device-width, initial-scale=1" />
			<meta name="description" content="A performant site built with Next.js" />
			@try {
				<>
					<title>{head.title}</title>
					<meta property="og:title" content={head.ogTitle} />
					<meta property="og:description" content={head.description} />
					<meta property="og:image" content={head.image} />
					<meta property="og:image:width" content={head.width} />
					<meta property="og:image:height" content={head.height} />
					<meta name="twitter:card" content="summary_large_image" />
					<meta name="twitter:title" content={head.ogTitle} />
					<meta name="twitter:description" content={head.description} />
					<meta name="twitter:image" content={head.image} />
				</>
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
