import { homePage, nextPage, resumeSession, savedToken } from './session.ts';

/** Someone this browser still knows is not asked again: the page they wanted opens. */
export async function resumeSignIn(element: HTMLElement): Promise<void> {
	if (!savedToken()) return;
	element.style.visibility = 'hidden';
	if (await resumeSession()) {
		const next = nextPage();
		location.replace(next === '/' ? homePage() : next);
	} else element.style.visibility = '';
}
