import { showTip } from './tip.ts';

/** The count of the hour under the pointer (or focus), beside its dot. */
export function weekDots(box: HTMLElement): () => void {
	const over = (event: Event) => {
		const dot = (event.target as Element).closest<HTMLElement>('[data-tip]');
		if (!dot?.dataset.tip) return showTip(null);
		const { right, top, height } = dot.getBoundingClientRect();
		showTip({ text: dot.dataset.tip }, { x: right + 4, y: top + height / 2 }, true);
	};
	const leave = () => showTip(null);
	box.addEventListener('pointerover', over);
	box.addEventListener('pointerleave', leave);
	box.addEventListener('focusin', over);
	box.addEventListener('focusout', leave);
	return leave;
}
