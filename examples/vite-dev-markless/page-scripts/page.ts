// Every page's module script: VitePress's client behaviour for the whole site, the docs layout's, and the homepage's
// Rive animations from their own module, loaded only where a page has them.
import { onPage } from './site.ts';
import './docs.ts';
import './live.ts';
import './releases.ts';

// A build output, so an address and not a module of this source tree.
const HOME: string = '/page-scripts/home.js';

onPage(() => {
	if (document.querySelector('.marketing-layout canvas[data-rive]')) void import(/* @vite-ignore */ HOME);
});
