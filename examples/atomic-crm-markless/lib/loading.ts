// The header's refresh button turns into a spinner while anything is read or saved (admin/refresh-button.tsx, ra-core's
// useLoading). What does so reports itself here; the button's behaviour swaps its icon.
const SPINNER = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-circle animate-spin" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg>';
let running = 0;
let show: ((busy: boolean) => void) | undefined;

export function loading<T>(work: Promise<T>): Promise<T> {
	if (running++ === 0) show?.(true);
	const done = () => {
		if (--running === 0) show?.(false);
	};
	void work.then(done, done);
	return work;
}

/** A list goes to another address: the page stays, and Markless marks what shows the old rows as busy until the new ones are there
 * (the first time a few frames late, as the code for it is loaded then). */
export const rowsThere = (): Promise<void> =>
	new Promise((there) => {
		let first = 10;
		const look = () => {
			const busy = document.querySelector('[aria-busy="true"]:not(form)');
			if (busy) first = 0;
			else if (!first--) return there();
			requestAnimationFrame(look);
		};
		look();
	});

/** On the refresh button, which comes with its own icon. */
export const loadingSign = (button: HTMLElement) => {
	const icon = button.firstElementChild!;
	const mine = (busy: boolean) => {
		if (busy === !icon.isConnected) return;
		if (busy) icon.insertAdjacentHTML('beforebegin', SPINNER);
		else button.querySelector('.animate-spin')?.replaceWith(icon);
		if (busy) icon.remove();
	};
	show = mine;
	mine(running > 0);
	return () => {
		if (show === mine) show = undefined;
	};
};
