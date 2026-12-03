// App.tsx's context menu as far as its state goes: openContextMenu for the element or canvas under the pointer, and the touch long-press
// (maybeOpenContextMenuAfterPointerDownOnTouchDevices) that opens it. The menu is the page's declared state for its type.
import { hitsCommonBounds } from './selection.ts';
import { coords, elementsAt, hitThreshold, select, setState, showDeclared, type Editor, type El } from './state.ts';

const STATES = { canvas: 'canvas-context-menu-open', element: 'shape-context-menu-open' } as const;

// Which menu the app's contextMenu is: its items (getContextMenuItems) are the page's, so the state keeps none.
const menuType = new WeakMap<Editor, keyof typeof STATES>();
// App.tsx's module-level touchTimeout and invalidateContextMenu.
let touchTimeout = 0;
let invalidated = false;

/** getElementAtPosition with preferSelected: of several hit, the topmost selected one. */
function elementForMenu(ed: Editor, x: number, y: number): El | null {
	const all = elementsAt(ed, x, y);
	if (all.length > 1) {
		const selected = [...all].reverse().find((el) => ed.state.selectedElementIds[el.id]);
		if (selected) return selected;
		const top = all[all.length - 1];
		return ed.e.hitElementItself({ point: ed.e.pointFrom(x, y), element: top, threshold: hitThreshold(ed, top) / 2, elementsMap: ed.scene.getNonDeletedElementsMap(), frameNameBound: null }) ? top : all[all.length - 2];
	}
	return all[0] ?? null;
}

/** App.openContextMenu: a touch or pen press opens it only with the preferred selection tool; the element under it is selected first. */
export function openContextMenu(ed: Editor, pointer: { clientX: number; clientY: number; button?: number; pointerType?: string }): void {
	const { state } = ed;
	if ((pointer.pointerType === 'touch' || (pointer.pointerType === 'pen' && pointer.button !== 2)) && state.activeTool.type !== state.preferredSelectionTool.type) return;
	const { x, y } = coords(ed, pointer);
	const element = elementForMenu(ed, x, y);
	const type = element || hitsCommonBounds(ed, { x, y }, ed.scene.getSelectedElements(state)) ? 'element' : 'canvas';
	const { top: offsetTop, left: offsetLeft } = ed.container.getBoundingClientRect();
	if (element && !ed.state.selectedElementIds[element.id]) select(ed, [element]);
	setState(ed, { showHyperlinkPopup: false });
	menuType.set(ed, type);
	setState(ed, { contextMenu: { top: pointer.clientY - offsetTop, left: pointer.clientX - offsetLeft, items: [] } });
	ed.repaint();
}

/** The declared context menu state for the menu the app has open, the other one off. */
export function showContextMenu(ed: Editor): void {
	const open = ed.state.contextMenu ? menuType.get(ed) : undefined;
	for (const [type, name] of Object.entries(STATES)) showDeclared(ed, name, type === open);
}

/** maybeOpenContextMenuAfterPointerDownOnTouchDevices: a touch held still opens the menu at the first touch; a second touch cancels it. */
export function touchDownForMenu(ed: Editor, event: PointerEvent): void {
	if (event.pointerType !== 'touch') return;
	invalidated = false;
	if (touchTimeout) {
		invalidated = true;
		return;
	}
	touchTimeout = window.setTimeout(() => {
		touchTimeout = 0;
		if (!invalidated) openContextMenu(ed, event);
	}, ed.e.TOUCH_CTX_MENU_TIMEOUT);
}

/** handleTouchMove: a touch that moves is no long-press. */
export function touchMovedForMenu(): void {
	invalidated = true;
}

/** resetContextMenuTimer. */
export function resetMenuTimer(): void {
	clearTimeout(touchTimeout);
	touchTimeout = 0;
	invalidated = false;
}

/** removePointer's reset, while a long-press is pending. */
export function pointerRemovedForMenu(): void {
	if (touchTimeout) resetMenuTimer();
}
