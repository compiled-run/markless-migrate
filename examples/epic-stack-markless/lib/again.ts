// Asking for the page already shown (a link to it, the same search once more): the original's router asks the server
// again, Markless's leaves the page as it is. The pages that can link to themselves load again on this signal.
const AGAIN = 'epic:again';
let pages = 0;
let asked = false;

/** Tells the page on the screen to load its data again. */
export function askAgain() {
	if (!pages) return;
	asked = true;
	document.dispatchEvent(new Event(AGAIN));
}

/** Calls `load` each time the page is asked for again, for as long as the page is shown. */
export function onAgain(load: () => void) {
	const listen = () => load();
	pages++;
	document.addEventListener(AGAIN, listen);
	return () => {
		pages--;
		document.removeEventListener(AGAIN, listen);
	};
}

/** Whether the load starting now was asked for by `askAgain`; true once. */
export function wasAsked() {
	const was = asked;
	asked = false;
	return was;
}
