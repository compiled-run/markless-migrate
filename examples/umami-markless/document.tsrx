import type { Children } from '@markless/core';
import { Html } from '@markless/router';
import './src/generated/zen.css';
import './styles/inter.css';
import './styles/app.css';
import { BOOT } from './lib/boot.ts';
import { direction, prefs } from './server/prefs.ts';
import { titleOf } from './server/titles.ts';

/** The original's app/layout.tsx. */
export default function Document({ url, children }: { readonly url?: { readonly pathname: string }; readonly children?: Children }) @{
	const { locale } = prefs();
	const title = titleOf(url?.pathname ?? '/');

	<Html lang={locale.split('-')[0]} dir={direction(locale)}>
		<head>
			<meta charset="utf-8" />
			<meta name="viewport" content="width=device-width, initial-scale=1" />
			<title>{title}</title>
			<script>{BOOT}</script>
			<script defer src={`/i18n/${locale}.js`}></script>
			<link rel="icon" href="/favicon.ico" />
			<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
			<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
			<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
			<link rel="manifest" href="/site.webmanifest" crossorigin="use-credentials" />
			<link rel="mask-icon" href="/safari-pinned-tab.svg" color="#5bbad5" />
			<meta name="msapplication-TileColor" content="#da532c" />
			<meta name="theme-color" content="#fafafa" media="(prefers-color-scheme: light)" />
			<meta name="theme-color" content="#2f2f2f" media="(prefers-color-scheme: dark)" />
			<meta name="robots" content="noindex,nofollow" />
			<link rel="preload" as="font" type="font/woff2" crossorigin="" href="/fonts/5f7025a340c0f0da-s.p.27fa3ydrbgk29.woff2" />
		</head>
		<body>{children}</body>
	</Html>
}
