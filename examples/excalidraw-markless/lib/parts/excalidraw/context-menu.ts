// App.tsx's context menu: openContextMenu for the element or canvas under the pointer, the touch long-press that opens it, and ContextMenu's
// items. The menu is the page's declared state for its type, captured with the items its capture showed: an item whose predicate fails is
// hidden, a label or check that follows the state is written, and a press closes the menu before the item's action runs.
import { toggleMinimap } from './minimap.ts';
import { copySelection, cut, pasteFromSystem } from './clipboard.ts';
import { openLink } from './hyperlink.ts';
import { runAction, type Action } from './menus.ts';
import { groupPredicate, ungroupPredicate } from './arrange.ts';
import { hitsCommonBounds } from './selection.ts';
import { toggleLinearEditor } from './text.ts';
import { coords, elementsAt, frameNameBound, hitThreshold, select, setState, showDeclared, type Editor, type El, type Engine } from './state.ts';

// One captured menu per set of items getContextMenuItems gives: the canvas (a variant with something drawn, for its export items), and
// the element menu declared once with a variant per set of element items: one shape (its own steps), a line or arrow (its editor's item), a text (its clipboard and container items),
// several shapes (Group) and a group (Ungroup).
const CANVAS = 'canvas-context-menu-open';
const ELEMENT = 'shape-context-menu-open';
const VARIANTS = { element: undefined, arrow: 'arrow', line: 'line', text: 'text', shapes: 'shapes', group: 'group' } as const;
type MenuType = 'canvas' | keyof typeof VARIANTS;
const POPOVER = '.popover.context-menu-popover';
/** The canvas menu's variant: captured with a shape drawn, it holds the export items an empty canvas's menu leaves out. */
const canvasVariant = (ed: Editor): string | undefined => (ed.scene.getNonDeletedElements().length > 0 ? 'drawn' : undefined);
const POPOVER_CONTAINER_GAP = 10;

// Which menu the app's contextMenu is: its items (getContextMenuItems) are the page's, so the state keeps none.
const menuType = new WeakMap<Editor, MenuType>();
// The contextMenu objects whose place at the pointer was given to the page.
const sentPlace = new WeakSet<object>();
// The contextMenu objects whose menu was placed and focused once it showed.
const placed = new WeakSet<object>();
// The contextMenu objects whose menu a press began in (a click on an item is that press's).
const pressedInMenu = new WeakSet<object>();
// App.tsx's module-level touchTimeout and invalidateContextMenu.
let touchTimeout = 0;
let invalidated = false;

interface Item {
	readonly run?: (ed: Editor) => void;
	readonly predicate?: (ed: Editor) => boolean;
	readonly label?: (ed: Editor) => string;
	readonly checked?: (ed: Editor) => boolean;
}

const selected = (ed: Editor): El[] => ed.scene.getSelectedElements(ed.state);
const action = (name: keyof Engine) => (ed: Editor) => runAction(ed, ed.e[name] as Action);
const property = (name: string) => (ed: Editor) => runAction(ed, ed.properties[name]!);
const preference = (name: keyof Engine): Item => ({ run: action(name), checked: (ed) => (ed.e[name] as Action).checked?.(ed.state) === true });

/** The items getContextMenuItems lists, by action name, as far as this editor runs them; the others close the menu and do nothing. */
const ITEMS: Readonly<Record<string, Item>> = {
	paste: { run: (ed) => void pasteFromSystem(ed) },
	cut: { run: (ed) => cut(ed, null) },
	copy: { run: copySelection },
	copyAsPng: { predicate: (ed) => ed.scene.getNonDeletedElements().length > 0 },
	copyAsSvg: { predicate: (ed) => ed.scene.getNonDeletedElements().length > 0 },
	selectAll: { run: action('actionSelectAll') },
	unlockAllElements: { run: action('actionUnlockAllElements'), predicate: (ed) => selected(ed).length === 0 && ed.scene.getNonDeletedElements().some((el: El) => el.locked) },
	gridMode: preference('actionToggleGridMode'),
	objectsSnapMode: preference('actionToggleObjectsSnapMode'),
	arrowBinding: preference('actionToggleArrowBinding'),
	midpointSnapping: preference('actionToggleMidpointSnapping'),
	zenMode: { ...preference('actionToggleZenMode'), predicate: (ed) => ed.host.editorInterface.formFactor !== 'phone' },
	viewMode: preference('actionToggleViewMode'),
	stats: preference('actionToggleStats'),
	minimap: { checked: (ed) => ed.state.minimapEnabled === true, run: toggleMinimap },
	copyStyles: { run: action('actionCopyStyles') },
	pasteStyles: { run: action('actionPasteStyles') },
	sendBackward: { run: property('sendBackward'), predicate: (ed) => ed.host.editorInterface.formFactor === 'desktop' },
	bringForward: { run: property('bringForward'), predicate: (ed) => ed.host.editorInterface.formFactor === 'desktop' },
	sendToBack: { run: property('sendToBack'), predicate: (ed) => ed.host.editorInterface.formFactor === 'desktop' },
	bringToFront: { run: property('bringToFront'), predicate: (ed) => ed.host.editorInterface.formFactor === 'desktop' },
	flipHorizontal: { run: action('actionFlipHorizontal') },
	flipVertical: { run: action('actionFlipVertical') },
	hyperlink: {
		run: (ed) => void openLink(ed),
		predicate: (ed) => selected(ed).length === 1,
		label: (ed) => ed.e.t(selected(ed)[0]?.link ? 'labels.link.edit' : 'labels.link.create'),
	},
	copyElementLink: { predicate: (ed) => selected(ed).length === 1 || (selected(ed).length > 1 && Object.keys(ed.state.selectedGroupIds).length > 0) },
	duplicateSelection: { run: property('duplicateSelection') },
	toggleElementLock: {
		run: action('actionToggleElementLock'),
		predicate: (ed) => selected(ed).length > 0 && !selected(ed).some((el: El) => el.locked && el.frameId),
		label: (ed) => ed.e.t(ed.scene.getSelectedElements({ selectedElementIds: ed.state.selectedElementIds, includeBoundTextElement: false }).every((el: El) => !el.locked) ? 'labels.elementLock.lock' : 'labels.elementLock.unlock'),
	},
	deleteSelectedElements: { run: (ed) => ed.deleteSelection() },
	group: { run: (ed) => runAction(ed, ed.arrange.group!), predicate: (ed) => groupPredicate(ed.e, ed.state, ed.host) },
	ungroup: { run: (ed) => runAction(ed, ed.arrange.ungroup!), predicate: (ed) => ungroupPredicate(ed.e, ed.state) },
	toggleLinearEditor: {
		run: toggleLinearEditor,
		predicate: (ed) => !ed.state.selectedLinearElement?.isEditing && selected(ed).length === 1 && ed.e.isLinearElement(selected(ed)[0]) && !ed.e.isElbowArrow(selected(ed)[0]),
	},
	wrapTextInContainer: { run: action('actionWrapTextInContainer') },
	wrapSelectionInFrame: { run: action('actionWrapSelectionInFrame') },
};

/** Which captured menu holds the items getContextMenuItems gives the selection. */
function elementMenu(ed: Editor): keyof typeof VARIANTS {
	const { e, state } = ed;
	const elements = selected(ed);
	if (elements.length === 1) {
		const [only] = elements;
		if (e.isTextElement(only)) return 'text';
		if (only.type === 'arrow' && !e.isElbowArrow(only)) return 'arrow';
		if (only.type === 'line') return 'line';
		return 'element';
	}
	if (elements.length === 0) return 'element';
	return e.getSelectedGroupIds(state).length > 0 && !groupPredicate(e, state, ed.host) ? 'group' : 'shapes';
}

/** getElementAtPosition with preferSelected and includeLockedElements: of several hit, the topmost selected one. */
function elementForMenu(ed: Editor, x: number, y: number): El | null {
	const all = elementsAt(ed, x, y, false, true);
	if (all.length > 1) {
		const chosen = [...all].reverse().find((el) => ed.state.selectedElementIds[el.id]);
		if (chosen) return chosen;
		const top = all[all.length - 1];
		return ed.e.hitElementItself({ point: ed.e.pointFrom(x, y), element: top, threshold: hitThreshold(ed, top) / 2, elementsMap: ed.scene.getNonDeletedElementsMap(), frameNameBound: frameNameBound(ed, top) }) ? top : all[all.length - 2];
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
	menuType.set(ed, type === 'canvas' ? 'canvas' : elementMenu(ed));
	setState(ed, { contextMenu: { top: pointer.clientY - offsetTop, left: pointer.clientX - offsetLeft, items: [] } });
	// Shown from the event: the event that turns the menu on carries the pointer's place, so the menu Markless inserts is there.
	showContextMenu(ed);
	ed.repaint();
}

/** ContextMenu's onClose: the menu gone and the container focused. */
export function closeContextMenu(ed: Editor): void {
	if (!ed.state.contextMenu) return;
	setState(ed, { contextMenu: null });
	showContextMenu(ed);
	ed.container.focus();
	ed.repaint();
}

const menuOf = (ed: Editor): HTMLElement | null => (ed.state.contextMenu ? ed.container.querySelector<HTMLElement>(POPOVER) : null);

/** The declared context menu state for the menu the app has open, the other one off; once shown, its items and its place. */
export function showContextMenu(ed: Editor): void {
	const open = ed.state.contextMenu ? menuType.get(ed) : undefined;
	// A menu opens at the pointer: the event that turns it on carries the place (the values convert found it takes), once per opening, so a
	// later render does not move it back from the place it is fitted to.
	const at = open !== undefined && !sentPlace.has(ed.state.contextMenu) ? { left: ed.state.contextMenu.left, top: ed.state.contextMenu.top } : undefined;
	if (at) sentPlace.add(ed.state.contextMenu);
	showDeclared(ed, CANVAS, open === 'canvas', canvasVariant(ed), open === 'canvas' ? at : undefined);
	if (open === undefined || open === 'canvas') showDeclared(ed, ELEMENT, false);
	else showDeclared(ed, ELEMENT, true, VARIANTS[open], at);
	const menu = menuOf(ed);
	if (!menu) return;
	showItems(ed, menu);
	if (!placed.has(ed.state.contextMenu)) {
		placed.add(ed.state.contextMenu);
		place(ed, menu);
		// Popover focuses itself when nothing inside it has the focus.
		if (!menu.contains(document.activeElement)) menu.focus();
	}
}

/**
 * Markless inserts the declared menu when its markup is ready, which can be a task after the event that opened it: as it is inserted, its
 * items and its place fitted to the editor are written, before the frame paints. (Its place at the pointer is the page's own state.)
 */
export function followContextMenu(ed: Editor): void {
	const inserted = (node: Node) => node instanceof Element && (node.matches(POPOVER) || node.querySelector(POPOVER) !== null);
	new MutationObserver((records) => {
		if (ed.state.contextMenu && records.some((record) => [...record.addedNodes].some(inserted))) showContextMenu(ed);
	}).observe(ed.container, { childList: true, subtree: true });
}

/** ContextMenu's filteredItems: each captured item shown while its predicate holds, a separator only right after a shown item. */
function showItems(ed: Editor, menu: HTMLElement): void {
	const rows = [...menu.querySelectorAll<HTMLElement>(':scope > ul > li, :scope > ul > hr')];
	let previousShown: 'item' | 'separator' | null = null;
	for (const row of rows) {
		if (row.tagName === 'HR') {
			const shown = previousShown === 'item';
			row.hidden = !shown;
			if (shown) previousShown = 'separator';
			continue;
		}
		const item = ITEMS[row.getAttribute('data-testid') ?? ''];
		const shown = item?.predicate?.(ed) !== false;
		row.hidden = !shown;
		if (!shown) continue;
		previousShown = 'item';
		const label = item?.label?.(ed);
		// The captured label's text node carries the label, so no node is replaced.
		const text = row.querySelector('.context-menu-item__label')?.firstChild;
		if (label !== undefined && text?.nodeType === Node.TEXT_NODE && (text as Text).data !== label) (text as Text).data = label;
		if (item?.checked) row.querySelector('.context-menu-item')?.classList.toggle('checkmark', item.checked(ed));
	}
}

/** Popover's fitInViewport: at the pointer, kept 10 px inside the editor. */
function place(ed: Editor, menu: HTMLElement): void {
	const { top, left } = ed.state.contextMenu;
	const viewportWidth = ed.state.width ?? window.innerWidth;
	const viewportHeight = ed.state.height ?? window.innerHeight;
	menu.style.removeProperty('width');
	menu.style.removeProperty('height');
	menu.style.removeProperty('overflow-x');
	menu.style.removeProperty('overflow-y');
	const { width, height } = menu.getBoundingClientRect();
	const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
	const maxWidth = Math.max(0, viewportWidth - POPOVER_CONTAINER_GAP * 2);
	if (width >= maxWidth) Object.assign(menu.style, { width: `${maxWidth}px`, left: `${POPOVER_CONTAINER_GAP}px`, overflowX: 'scroll' });
	else menu.style.left = `${clamp(left, POPOVER_CONTAINER_GAP, viewportWidth - POPOVER_CONTAINER_GAP - width)}px`;
	const maxHeight = Math.max(0, viewportHeight - POPOVER_CONTAINER_GAP * 2);
	if (height >= maxHeight) Object.assign(menu.style, { height: `${maxHeight}px`, top: `${POPOVER_CONTAINER_GAP}px`, overflowY: 'scroll' });
	else menu.style.top = `${clamp(top, POPOVER_CONTAINER_GAP, viewportHeight - POPOVER_CONTAINER_GAP - height)}px`;
}

/** A press on an item: the menu closes, then the item's action runs (ContextMenu's onClose callback). */
export function contextMenuClick(ed: Editor, target: Element, event?: Event): boolean {
	const row = target.closest(`${POPOVER} li[data-testid]`);
	if (!row || !ed.state.contextMenu) return false;
	// The release of the long press that opened the menu is no press on an item: the original's menu takes no click from it.
	// (A click from the keyboard has no press: its detail is 0.)
	if (event instanceof MouseEvent && event.detail > 0 && !pressedInMenu.has(ed.state.contextMenu)) return true;
	const item = ITEMS[row.getAttribute('data-testid')!];
	closeContextMenu(ed);
	item?.run?.(ed);
	return true;
}

/** Popover's onCloseRequest: a press anywhere outside the menu closes it. */
export function contextMenuPointerDown(ed: Editor, target: EventTarget | null): void {
	const menu = menuOf(ed);
	if (!menu) return;
	if (target instanceof Node && menu.contains(target)) pressedInMenu.add(ed.state.contextMenu);
	else closeContextMenu(ed);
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
