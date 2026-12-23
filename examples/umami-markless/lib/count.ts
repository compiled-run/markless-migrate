// A number that changes counts from the old one to the new, on the spring the original gives it (stiffness 170, damping 26).
import { WRITE } from './numbers.ts';

const shown = new WeakMap<Element, number>();
const SPEED = Math.sqrt(170);

/** `onBeforeUpdate`: where the count is now. */
export const countFrom = (element: HTMLElement): number => shown.get(element) ?? Number(element.dataset.count);

/** `onAfterUpdate`: counts on from there. `data-count` is the number, `data-kind` how it is written, `data-unit` the currency. */
export function countTo(element: HTMLElement, from: unknown): void {
	const to = Number(element.dataset.count);
	const text = element.firstChild as Text | null;
	if (
		!text ||
		typeof from !== 'number' ||
		!Number.isFinite(from) ||
		from === to ||
		document.hidden ||
		matchMedia('(prefers-reduced-motion: reduce)').matches
	) {
		shown.delete(element);
		return;
	}
	const last = text.data;
	const write = WRITE[element.dataset.kind ?? 'number']!;
	const start = performance.now();
	const step = (now: number) => {
		if (shown.get(element) === undefined || Number(element.dataset.count) !== to || !element.isConnected) return;
		const t = Math.max(0, now - start) / 1000;
		const left = (from - to) * (1 + SPEED * t) * Math.exp(-SPEED * t);
		if (t > 1.2) {
			text.data = last;
			shown.delete(element);
			return;
		}
		shown.set(element, to + left);
		text.data = write(to + left, element.dataset.unit ?? '');
		requestAnimationFrame(step);
	};
	shown.set(element, from);
	text.data = write(from, element.dataset.unit ?? '');
	requestAnimationFrame(step);
}
