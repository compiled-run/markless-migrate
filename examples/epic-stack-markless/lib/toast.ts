// A toast's life, as sonner runs it: mounted on the next frame (its entry animation), gone after four seconds.
export const showToast = (id: string, close: () => void) => (li: HTMLElement) => {
	const frame = requestAnimationFrame(() => li.setAttribute('data-mounted', 'true'));
	const height = li.getBoundingClientRect().height;
	li.style.setProperty('--initial-height', `${height}px`);
	li.parentElement?.style.setProperty('--front-toast-height', `${height}px`);
	const timer = setTimeout(() => {
		li.setAttribute('data-removed', 'true');
		setTimeout(close, 200);
	}, 4000);
	return () => {
		cancelAnimationFrame(frame);
		clearTimeout(timer);
		void id;
	};
};
