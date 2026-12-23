// The one dark label that follows the pointer over a chart or the map, and stands beside a dot of the week.
let box: HTMLElement | undefined;

export type Tip = { readonly title?: string; readonly text: string; readonly color?: string };

export function showTip(tip: Tip | null, at?: { readonly x: number; readonly y: number }, beside = false): void {
	if (!tip) {
		box?.remove();
		box = undefined;
		return;
	}
	if (!box) {
		box = document.createElement('div');
		box.setAttribute('role', 'tooltip');
		document.body.append(box);
	}
	box.className = beside ? 'float-tip beside' : 'float-tip';
	const line = document.createElement('div');
	line.className = 'float-tip-line';
	if (tip.color) {
		const dot = document.createElement('i');
		dot.style.background = tip.color;
		line.append(dot);
	}
	line.append(tip.text);
	const title = document.createElement('div');
	title.textContent = tip.title ?? '';
	box.replaceChildren(...(tip.title ? [title, line] : [line]));
	if (at) moveTip(at);
}

/** Over the pointer, and never past the edges of the window. */
export function moveTip({ x, y }: { readonly x: number; readonly y: number }): void {
	if (!box) return;
	const { offsetWidth: width, offsetHeight: height } = box;
	const beside = box.classList.contains('beside');
	const within = (at: number, low: number, high: number) => Math.min(Math.max(at, low), Math.max(low, high));
	box.style.left = `${beside ? x : within(x, width / 2 + 8, innerWidth - width / 2 - 8)}px`;
	box.style.top = `${beside ? y : within(y, height + 18, innerHeight - 8)}px`;
}
