// The eye dropper (EyeDropper.tsx, opened through App.host's setActiveEyeDropper): the page's declared state shows its backdrop and color
// preview in the editor's eye dropper container; the preview follows the pointer with the canvas color under it, a release picks that
// color, Escape, a window blur or a press outside cancels. LayerUI's onChange (a held press previews the pick on the selection) and
// onSelect (the dropper stays open on Alt when it keeps open on Alt) are its callbacks.
import { setState, showDeclared, type Editor, type El } from './state.ts';

const STATE = 'eyedropper-open';
const BACKDROP = '.excalidraw-eye-dropper-backdrop';
const PREVIEW = '.excalidraw-eye-dropper-preview';
const GAP = 7;
// EyeDropper.tsx's cursor: its icon's paths (icons.tsx eyeDropperIconSvgPaths), white under a dark outline, the tip the hotspot.
const ICON_PATHS = ['M4 16l11.7 -11.7a1 1 0 0 1 1.4 0l2.6 2.6a1 1 0 0 1 0 1.4l-11.7 11.7h-4v-4z', 'M11 7l6 6'];

export type ColorPickerType = 'elementBackground' | 'elementStroke' | 'canvasBackground';

/** EyeDropperProperties. */
export interface EyeDropperProperties {
	readonly keepOpenOnAlt: boolean;
	readonly swapPreviewOnAlt?: boolean;
	readonly onSelect: (color: string, event: PointerEvent) => void;
	readonly colorPickerType: ColorPickerType;
}

interface Open {
	readonly props: EyeDropperProperties;
	/** Removes the listeners the dropper's effect added. */
	detach?: () => void;
	/** The selected elements as the dropper opened (useExcalidrawElements and getSelectedElements at render). */
	readonly selected: El[];
	holding: boolean;
}

const open = new WeakMap<Editor, Open>();

export const activeEyeDropper = (ed: Editor): EyeDropperProperties | null => open.get(ed)?.props ?? null;

const cursorOf = (ed: Editor): string => {
	const paths = ICON_PATHS.map((path, idx) => `<path fill="${idx === 0 ? '#fff' : ''}" d="${path}" />`).join('');
	return `url(data:${ed.e.MIME_TYPES.svg},${encodeURIComponent(`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke-linecap="round" stroke-linejoin="round"><g stroke="#fff" stroke-width="5">${paths}</g><g stroke="#1b1b1f" stroke-width="1.25">${paths}</g></svg>`)}) 2 21, auto`;
};

const backdropOf = (ed: Editor) => ed.container.querySelector<HTMLElement>(BACKDROP);

/** App.host.setActiveEyeDropper: the dropper (LayerUI renders it outside the phone layout), or none. */
export function setActiveEyeDropper(ed: Editor, props: EyeDropperProperties | null): void {
	if (!props) {
		close(ed);
		return;
	}
	if (ed.host.editorInterface.formFactor === 'phone') return;
	open.get(ed)?.detach?.();
	const dropper: Open = { props, selected: ed.scene.getSelectedElements(ed.state), holding: false };
	open.set(ed, dropper);
	showDeclared(ed, STATE, true);
	selectTriggers(true);
	// The effect once the backdrop is on the page: its cursor, the focus for Escape, the preview at the last pointer, and its listeners.
	const mounted = (frames: number) => requestAnimationFrame(() => {
		const backdrop = backdropOf(ed);
		if (open.get(ed) !== dropper) return;
		// The page renders the declared state over a frame or more.
		if (!backdrop) {
			if (frames > 0) mounted(frames - 1);
			return;
		}
		backdrop.style.cursor = cursorOf(ed);
		backdrop.tabIndex = -1;
		backdrop.focus();
		const last = ed.host.lastPointerMoveEvent as PointerEvent | undefined;
		move(ed, { clientX: last?.clientX ?? 0, clientY: last?.clientY ?? 0, altKey: false });
		// Not preventDefault on the press, which would stop the moves.
		const down = (event: PointerEvent) => {
			dropper.holding = true;
			event.stopImmediatePropagation();
		};
		const up = (event: PointerEvent) => release(ed, dropper, event);
		const key = (event: KeyboardEvent) => {
			if (event.key !== ed.e.KEYS.ESCAPE) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			close(ed);
		};
		const moved = (event: PointerEvent) => void move(ed, event);
		const blur = () => close(ed);
		// useOutsideClick: a press anywhere but the preview, the backdrop or a dropper trigger cancels.
		const outside = (event: PointerEvent) => {
			const target = event.target instanceof Element ? event.target : null;
			if (!target?.closest(`${PREVIEW}, ${BACKDROP}, .excalidraw-eye-dropper-trigger`)) close(ed);
		};
		backdrop.addEventListener('keydown', key);
		backdrop.addEventListener('pointerdown', down);
		backdrop.addEventListener('pointerup', up);
		window.addEventListener('pointermove', moved, { passive: true });
		window.addEventListener('blur', blur);
		document.addEventListener('pointerdown', outside, true);
		dropper.detach = () => {
			backdrop.removeEventListener('keydown', key);
			backdrop.removeEventListener('pointerdown', down);
			backdrop.removeEventListener('pointerup', up);
			window.removeEventListener('pointermove', moved);
			window.removeEventListener('blur', blur);
			document.removeEventListener('pointerdown', outside, true);
		};
	});
	mounted(30);
}

function close(ed: Editor): void {
	const dropper = open.get(ed);
	if (!dropper) return;
	open.delete(ed);
	dropper.detach?.();
	const backdrop = backdropOf(ed);
	if (backdrop) backdrop.style.cursor = '';
	showDeclared(ed, STATE, false);
	selectTriggers(false);
	ed.repaint();
}

/** ColorInput's eye dropper trigger is `selected` while an eye dropper is open (the eyeDropperState atom), however it was opened. */
function selectTriggers(on: boolean): void {
	for (const trigger of document.querySelectorAll('.excalidraw-eye-dropper-trigger')) trigger.classList.toggle('selected', on);
}

/** The canvas color under the pointer, as a hex string. */
function colorAt(ed: Editor, clientX: number, clientY: number): string {
	const { state, e } = ed;
	const pixel = ed.canvas.getContext('2d')!.getImageData((clientX - state.offsetLeft) * window.devicePixelRatio, (clientY - state.offsetTop) * window.devicePixelRatio, 1, 1).data;
	return e.rgbToHex(pixel[0], pixel[1], pixel[2]);
}

const toApply = (ed: Editor, color: string) => (ed.state.theme === ed.e.THEME.DARK ? ed.e.removeDarkModeFilter(color) : color);

/** positionElementBesideCursor: beside the pointer, flipped to its other side where it would overflow, kept within the container. */
function beside(ed: Editor, cursor: number, size: number, container: number): number {
	const position = cursor + GAP + size > container ? cursor - GAP - size : cursor + GAP;
	return ed.e.clamp(position, 0, Math.max(0, container - size));
}

/** The window's pointermove while the dropper is open: the preview beside the pointer showing the color under it; a held press previews it. */
function move(ed: Editor, { clientX, clientY, altKey }: { clientX: number; clientY: number; altKey: boolean }): boolean {
	const dropper = open.get(ed);
	const backdrop = backdropOf(ed);
	const preview = backdrop?.querySelector<HTMLElement>(PREVIEW);
	if (!dropper || !backdrop || !preview) return false;
	const box = backdrop.getBoundingClientRect();
	preview.style.top = `${beside(ed, clientY - box.top, preview.offsetHeight, box.height)}px`;
	preview.style.left = `${beside(ed, clientX - box.left, preview.offsetWidth, box.width)}px`;
	const color = colorAt(ed, clientX, clientY);
	if (dropper.holding) change(ed, dropper, toApply(ed, color), altKey);
	preview.style.background = color;
	preview.style.setProperty('--eye-dropper-preview-border-color', ed.e.isColorDark(color) ? '#fff' : '#222');
	return true;
}

/** LayerUI's onChange: the color previewed on the selected elements (in place, uncaptured), or as the default of the color it targets. */
function change(ed: Editor, dropper: Open, color: string, altKey: boolean): void {
	const { e } = ed;
	const type = dropper.props.colorPickerType;
	if (type !== 'elementBackground' && type !== 'elementStroke') return;
	const property = altKey && dropper.props.swapPreviewOnAlt ? (type === 'elementBackground' ? 'strokeColor' : 'backgroundColor') : type === 'elementBackground' ? 'backgroundColor' : 'strokeColor';
	if (dropper.selected.length) {
		const elements = ed.scene.getNonDeletedElements();
		const elementsMap = e.arrayToMap(elements);
		for (const element of e.getSelectedElements(elements, ed.state, { includeBoundTextElement: property === 'strokeColor' }) as El[]) {
			e.mutateElement(element, elementsMap, e.getColorUpdate(element, property, color, elementsMap));
			e.ShapeCache.delete(element);
		}
		ed.scene.triggerUpdate();
	} else setState(ed, e.getColorTargetAppStateUpdates(e.resolveColorTarget(ed.state, ed.scene.getNonDeletedElements(), property), color));
	ed.repaint();
}

/** The release on the backdrop: the color under it picked (LayerUI's onSelect closes the dropper unless it keeps open on Alt). */
function release(ed: Editor, dropper: Open, event: PointerEvent): void {
	dropper.holding = false;
	// The press was not prevented, so the focus went to the body: back to the editor.
	ed.container.focus();
	event.stopImmediatePropagation();
	event.preventDefault();
	const color = toApply(ed, colorAt(ed, event.clientX, event.clientY));
	if (!(dropper.props.keepOpenOnAlt && event.altKey)) close(ed);
	dropper.props.onSelect(color, event);
	ed.repaint();
}
