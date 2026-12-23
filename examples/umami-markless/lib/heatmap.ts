/** A drawing of fixed size in a box: `--scale` on the box makes it fit where there is less room. */
export const fitWidth = (wide: number) => (box: HTMLElement) => {
	const fit = () => {
		const scale = box.clientWidth && wide ? Math.min(1, box.clientWidth / wide) : 1;
		box.style.setProperty('--scale', String(scale));
	};
	const observer = new ResizeObserver(fit);
	observer.observe(box);
	fit();
	return {
		update(next: number) {
			wide = next;
			fit();
		},
		destroy: () => observer.disconnect(),
	};
};

/** The marks wait for the page under them to show, but no longer than the original has them wait. */
export const awaitLook = (address: string) => (look: HTMLElement) => {
	const box = look.closest<HTMLElement>('.heat-canvas');
	let timer: ReturnType<typeof setTimeout>;
	const show = () => {
		clearTimeout(timer);
		box?.removeAttribute('data-waiting');
	};
	const update = (next: string) => {
		show();
		if (!next) return;
		box?.setAttribute('data-waiting', '');
		timer = setTimeout(show, 1500);
	};
	update(address);
	look.addEventListener('load', show, true);
	return { update, destroy: show };
};
