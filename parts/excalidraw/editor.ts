// Excalidraw's editor on its own React-free engine: what App.tsx does between the page's events and the engine (tools, pointer sessions, keys,
// rendering), with each tool's glue in its own module. The engine is a module the site loads when the canvases are shown.
import { cropKey } from './crop.ts';
import { addNewImagesToImageCache } from './images.ts';
import { bucketDown, cancelBucket, closeTemporaryEyeDropper, cycleBackgroundColor, openEyeDropper, openTemporaryEyeDropper } from './bucket-fill.ts';
import { closeLayer, layerOf } from '../layer.ts';
import { minimapClick, showMinimap } from './minimap.ts';
import { isFrameName, showFrameNames } from './frames.ts';
import { lassoDown } from './lasso.ts';
import { dropFile, exportClick, exportInput, fileKey, showExport } from './files.ts';
import type { Part } from '../index.ts';
import { arrangeActions, arrangeForButton, showArrange } from './arrange.ts';
import { contextMenuClick, contextMenuPointerDown, followContextMenu, openContextMenu, pointerRemovedForMenu, resetMenuTimer, showContextMenu, touchDownForMenu, touchMovedForMenu } from './context-menu.ts';
import { dialogClick, dialogKey, searchAction, sessionInput, showBrowseLink, showSavedMenu, showSavedSidebar, showSidebar, showSidebarDock, followSidebarTabFocus, followMainMenuEscape, sidebarPointerDown, sidebarTabKey } from './dialogs.ts';
import { eraserDown } from './eraser.ts';
import { applyForTool, keepCursor, setCursor } from './cursor.ts';
import { finalize } from './finalize.ts';
import { fontPickClick, showFontPicks, startFonts } from './fonts.ts';
import { fontPickerKey, fontRowClick, fontPointer, fontSearchInput, showFontRows } from './font-picker.ts';
import { notePointerType, refreshEditorInterface, showFormFactor } from './form-factor.ts';
import { freedrawDown } from './freedraw.ts';
import { gestureDown, gestureMove, gestureUp, newGesture, touchEnd, touchStart } from './gesture.ts';
import { hold, holding, holdPress, holdPressClick, holdPressOut, replay } from './held.ts';
import { capture, commit, startHistory, travel } from './history.ts';
import { drawShapeDown, drawShapeTrail } from './drawshape.ts';
import { cut, cutForKey, pasteShortcut, startClipboard } from './clipboard.ts';
import { isLinkButton, linkForKey, linkKey, openLink, showLink } from './hyperlink.ts';
import { consumesContextMenuEvent, panStart, startsPan } from './hand.ts';
import { linearDown, linearHover } from './linear.ts';
import { actionForKey, extraToolsClick, fitForKey, followDropdownFocus, followMainMenu, followPopups, menuClick, menuInput, runAction, showMenus, syncActionResult, zoomToFit, type ActionResult } from './menus.ts';
import { paletteEarlyKey, paletteHover, paletteInput, palettePick, paletteKey } from './palette.ts';
import { iconPickerKey, keepFocusInPicker, pickerNavKey, panelClick, panelInput, moreOptionsClick, popoverClick, popoverToggleClick, popoverInput, pickerKey, escapeStaysInHex, hexInputKeeps, propertyActions, selectionState, showProperties, showsFill } from './properties.ts';
import { phoneCanvasDown, phoneExtraToolsClick, phoneToolClick, showPhone } from './phone.ts';
import { layout, paint } from './render.ts';
import { showHint } from './hints.ts';
import { languageInput, startLanguage } from './i18n.ts';
import { hideTooltip, tooltipOut, tooltipOver } from './tooltip.ts';
import { followScene, searchInput, searchKey, searchPick } from './search.ts';
import { hitsCommonBounds, hoverCursor, selectionDown } from './selection.ts';
import { createFrame, createGeneric, dragGeneric, finishGeneric } from './shape.ts';
import { coords, elementAt, mirrorRootOnCopies, elementsAt, ENGINE_NAMES, gridSize, hitElement, setState, showDeclared, type Editor, type El, type AppState, type Engine, type Press, type Session } from './state.ts';
import { keyvalGet } from './file-storage.ts';
import { restoreFiles, restoreSaved, startSaving, startTabSync } from './storage.ts';
import { appText, canvasClick, canvasDoubleClick, enterKey, textDown } from './text.ts';
import { followSystem, isThemeKey, showTheme, toggleTheme } from './theme.ts';
import { setActiveTool, showTool, showViewMode, toggleLock, toolForKey, TOOLS } from './toolbar.ts';
import { showZoom, startViewport, zoom, zoomForKey } from './viewport.ts';

export { toolForKey, TOOLS } from './toolbar.ts';
export type { Engine } from './state.ts';

const editors = new Map<HTMLElement, Editor>();
const CONTAINER = '.excalidraw-container';
const STATIC = 'canvas.excalidraw__canvas.static';
const INTERACTIVE = 'canvas.excalidraw__canvas.interactive';
const GENERIC = new Set(['rectangle', 'diamond', 'ellipse', 'stickynote']);
// The declared states that show the Fill row (lib/site/states.json), one per panel markup that holds it.
const FILL_STATES = ['rectangle-tool-background', 'ellipse-tool-background', 'rectangle-selected-background', 'ellipse-selected-background'];

/** App.tsx's initialPointerDownState. */
function pressOf(ed: Editor, event: PointerEvent): Press {
	const { e, scene, state } = ed;
	const origin = coords(ed, event);
	const selected = scene.getSelectedElements(state);
	const [minX, minY, maxX, maxY] = e.getCommonBounds(selected);
	const elbowOnly = selected.length === 1 && e.isElbowArrow(selected[0]);
	const [gx, gy] = e.getGridPoint(origin.x, origin.y, elbowOnly ? null : gridSize(ed, event));
	return {
		origin,
		originInGrid: { x: gx, y: gy },
		lastCoords: { ...origin },
		withCmdOrCtrl: event.metaKey || event.ctrlKey,
		originalElements: new Map(scene.getNonDeletedElements().map((el: { id: string }) => [el.id, e.deepCopyElement(el)])),
		resize: { handleType: false, isResizing: false, offset: { x: 0, y: 0 }, arrowDirection: 'origin', center: { x: (maxX + minX) / 2, y: (maxY + minY) / 2 } },
		hit: { element: null, allHitElements: [], wasAddedToSelection: false, hasHitCommonBoundingBoxOfSelectedElements: hitsCommonBounds(ed, origin, selected) },
		drag: { hasOccurred: false, offset: null, origin: { ...origin }, blockDragging: false, lastOffset: { x: 0, y: 0 } },
		boxSelection: { hasOccurred: false },
	};
}

/** handleCanvasPointerDown: the active tool's handler, then window listeners for the move (one per frame) and the release. */
function pointerDown(ed: Editor, event: PointerEvent): boolean {
	ed.endSession?.(event);
	if (ed.state.contextMenu) setState(ed, { contextMenu: null });
	phoneCanvasDown(ed);
	gestureDown(ed, event);
	touchDownForMenu(ed, event);
	notePointerType(ed, event);
	if (event.button !== 0 && !startsPan(ed, event)) return false;
	// Not while two fingers are down: they zoom and pan.
	if (ed.gesture.pointers.size > 1) {
		cancelBucket(ed);
		return true;
	}
	if (ed.typing) ed.typing.submit();
	if (startsPan(ed, event)) {
		panStart(ed, event);
		return true;
	}
	// handleCanvasPointerDown: with Ctrl not held, binding is as the preference says.
	if (!event.ctrlKey) bindingAsPreferred(ed);
	const type = ed.state.activeTool.type;
	ed.lastPointerDown = event;
	const press = pressOf(ed, event);
	setState(ed, { selectedElementsAreBeingDragged: false, cursorButton: 'down' });
	savePointer(ed, event);
	let session: Session | undefined;
	if (type === 'selection') session = selectionDown(ed, event, press);
	else if (type === 'lasso') session = lassoDown(ed, event, press);
	else if (type === 'text') session = textDown(ed, press);
	else if (type === 'arrow' || type === 'line') session = linearDown(ed, event, type, press);
	else if (type === 'freedraw') session = freedrawDown(ed, event, press);
	else if (type === 'eraser') session = eraserDown(ed, press);
	else if (type === 'bucketfill') session = bucketDown(ed, press);
	else if (type === 'autoshape') session = drawShapeDown(ed, press, () => finalize(ed));
	else if (GENERIC.has(type) || type === 'frame') {
		const element = type === 'frame' ? createFrame(ed, press) : createGeneric(ed, type, press);
		session = {
			move(ev, pointer) {
				press.lastCoords.x = pointer.x;
				press.lastCoords.y = pointer.y;
				dragGeneric(ed, press, ev, false);
			},
			up(ev) {
				finishGeneric(ed, element, ev, press);
			},
		};
	}
	ed.repaint();
	if (session?.handled) return true;
	const move = ed.e.throttleRAF((ev: PointerEvent) => {
		ed.lastPointerMove = ev;
		ed.host.lastPointerMoveEvent = ev;
		const pointer = coords(ed, ev);
		ed.host.lastPointerMoveCoords = pointer;
		session?.move?.(ev, pointer);
		ed.repaint();
	});
	const up = (ev: PointerEvent) => {
		ed.endSession = undefined;
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
		move.flush();
		ed.lastPointerUpIsDoubleClick = ed.lastPointerUp !== undefined && ev.timeStamp - ed.lastPointerUp.timeStamp <= ed.e.TAP_TWICE_TIMEOUT;
		ed.lastPointerUp = ev;
		const before = ed.state;
		session?.up?.(ev);
		if (!ev.ctrlKey) bindingAsPreferred(ed);
		if (shouldCapture(ed, before)) capture(ed);
		setState(ed, { cursorButton: 'up' });
		savePointer(ed, ev);
		showTool(ed);
		ed.repaint();
		// The pointer up reaches its hover refresh for the selection tool and the shapes; a line, a stroke, the eraser or text being edited returned before it.
		if ((type === 'selection' || GENERIC.has(type)) && !ed.state.editingTextElement) refreshHover(ed, ev);
	};
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
	ed.endSession = up;
	return true;
}

/** isBindingEnabled back to what the binding preference says, where Cmd/Ctrl had turned it. */
function bindingAsPreferred(ed: Editor): void {
	const preferred = ed.state.bindingPreference === 'enabled';
	if (ed.state.isBindingEnabled !== preferred) setState(ed, { isBindingEnabled: preferred });
}

/** AppCursor.refreshHover once the release has settled: the hover cursor where a mouse pointer now rests. */
function refreshHover(ed: Editor, event: PointerEvent): void {
	if (event.pointerType && event.pointerType !== 'mouse') return;
	const { clientX, clientY, altKey, shiftKey, ctrlKey, metaKey } = event;
	ed.interactive.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX, clientY, altKey, shiftKey, ctrlKey, metaKey }));
}

/** componentDidUpdate's state rules: export follows the theme, an empty scene shows the welcome screen again, deleted elements leave the selection. */
function didUpdate(ed: Editor): void {
	// The export dialog's dark mode choice (sessionExportThemeOverride) stands over the theme for the session.
	const exportWithDarkMode = (ed.host.sessionExportThemeOverride ?? ed.state.theme) === ed.e.THEME.DARK;
	if (ed.state.exportWithDarkMode !== exportWithDarkMode) setState(ed, { exportWithDarkMode });
	if (!ed.state.showWelcomeScreen && !ed.scene.getElementsIncludingDeleted().length) setState(ed, { showWelcomeScreen: true });
	// App.scheduleImageRefresh's failsafe: an image element whose file is held but not cached yet (a redo, a loaded scene) gets its <img>.
	if (Object.keys(ed.files).length && ed.e.getInitializedImageElements(ed.scene.getNonDeletedElements()).some((element: El) => !ed.imageCache.has(element.fileId))) void addNewImagesToImageCache(ed);
	// The selection holds only elements that are there: deleted ones leave it (an undo that removes a selected element).
	const stale = Object.keys(ed.state.selectedElementIds).filter((id) => {
		const element = ed.scene.getElement(id);
		return !element || element.isDeleted;
	});
	if (stale.length) {
		const next = { ...ed.state.selectedElementIds };
		for (const id of stale) delete next[id];
		setState(ed, { selectedElementIds: ed.e.makeNextSelectedElementIds(next, ed.state) });
	}
	// handleInteractionStateChange: entering view mode ends what was going on (terminateActiveInteraction), leaving it clears the selection.
	const viewMode = ed.state.viewModeEnabled === true;
	if (viewMode !== (ed.viewMode ?? false)) {
		ed.viewMode = viewMode;
		const cleared = { selectedElementIds: ed.e.makeNextSelectedElementIds({}, ed.state), selectedGroupIds: {}, editingGroupId: null, activeEmbeddable: null, showHyperlinkPopup: false };
		if (viewMode) {
			setState(ed, {
				contextMenu: null, openPopup: null, cursorButton: 'up', bindMode: 'orbit', activeLockedId: null, selectedElementsAreBeingDragged: false, selectionElement: null,
				resizingElement: null, isResizing: false, isRotating: false, isCropping: false, croppingElementId: null, suggestedBinding: null, frameToHighlight: null, elementsToHighlight: null,
				textToolHover: null, snapLines: [], ...cleared,
			});
		} else setState(ed, cleared);
	}
}

/** The capture at the end of onPointerUpFromPointerDownHandler, for the tools whose release reaches it (shapes, text, selection). */
function shouldCapture(ed: Editor, before: Editor['state']): boolean {
	const type = before.activeTool.type;
	// A sticky note's release schedules its own capture and returns before this one.
	if (!['selection', 'lasso', 'text', 'frame', ...GENERIC].includes(type) || type === 'stickynote' || ed.state.editingTextElement) return false;
	return (type !== 'selection' && type !== 'lasso') || ed.e.isSomeElementSelected(ed.scene.getNonDeletedElements(), ed.state) || !ed.e.isShallowEqual(ed.state.previousSelectedElementIds, ed.state.selectedElementIds);
}

/** handleCanvasPointerMove with an arrow tool and nothing being drawn: the shape the arrow would bind to is suggested (its outline's midpoint). */
function suggestBindingOnHover(ed: Editor, event: PointerEvent): void {
	const { e, state } = ed;
	if (!e.isBindingElementType(state.activeTool.type) || state.newElement || !e.isBindingEnabled(state)) return;
	const point = e.pointFrom(ed.host.lastPointerMoveCoords.x, ed.host.lastPointerMoveCoords.y);
	const elementsMap = ed.scene.getNonDeletedElementsMap();
	const elbowed = state.currentItemArrowType === e.ARROW_TYPE.elbow;
	const hovered = e.getHoveredElementForBinding(point, ed.scene.getNonDeletedElements(), elementsMap, state.zoom);
	if (hovered) {
		// An elbow arrow started here with Alt held binds inside, where there are no midpoints to snap to.
		const inside = elbowed && event.altKey && e.isPointInElement(point, hovered, elementsMap);
		setState(ed, { suggestedBinding: { element: hovered, inside, midPoint: inside ? undefined : e.getSnapOutlineMidPoint(point, hovered, elementsMap, state.zoom, { elbowed }) } });
		ed.repaint();
	} else if (state.suggestedBinding) {
		setState(ed, { suggestedBinding: null });
		ed.repaint();
	}
}

/** handleCanvasPointerMove after its line placing: with the arrow tool and nothing drawn out, a pointer on a shape's outline but outside
 * it suggests that shape, binding on or off (with Cmd held too), and nothing clears it here. */
export function suggestOutlineOnHover(ed: Editor): void {
	const { e, state } = ed;
	if (state.activeTool.type !== 'arrow' || state.newElement) return;
	const point = e.pointFrom(ed.host.lastPointerMoveCoords.x, ed.host.lastPointerMoveCoords.y);
	const elementsMap = ed.scene.getNonDeletedElementsMap();
	const hit = e.getHoveredElementForBinding(point, ed.scene.getNonDeletedElements(), elementsMap, state.zoom);
	if (!hit || e.isPointInElement(point, hit, elementsMap)) return;
	setState(ed, { suggestedBinding: { element: hit, midPoint: e.getSnapOutlineMidPoint(point, hit, elementsMap, state.zoom, { elbowed: state.currentItemArrowType === e.ARROW_TYPE.elbow }) } });
	ed.repaint();
}

/** Whether a move over the canvas is handleCanvasPointerMove's here: always but during the editor's own press, whose session takes the
 * moves (a button held from a press elsewhere, on the panel say, still hovers: the arrow tool's outline shows). */
export function hoversCanvas(ed: Editor, event: PointerEvent): boolean {
	return !event.buttons || ed.endSession === undefined;
}

// excalidraw-app's CURSOR_SYNC_TIMEOUT: Collab's onPointerUpdate is throttled to it.
const CURSOR_SYNC_TIMEOUT = 33;
const pointerUpdates = new WeakMap<Editor, () => void>();

/**
 * App.savePointer: props.onPointerUpdate with the pointer, which excalidraw-app gives Collab's throttled onPointerUpdate. It sends
 * the pointer to a room's socket, which this port does not speak, so it sends nothing; its throttle runs as upstream's does, with or
 * without a room. Not while the view is panned, nor for a pointer at 0.
 */
function savePointer(ed: Editor, event: PointerEvent): void {
	if (ed.panning || !event.clientX || !event.clientY) return;
	let update = pointerUpdates.get(ed);
	if (!update) {
		const throttled: () => void = ed.e.throttle(() => {}, CURSOR_SYNC_TIMEOUT);
		pointerUpdates.set(ed, throttled);
		update = throttled;
	}
	update();
}

// snapping.ts isActiveToolNonLinearSnappable: the tools whose hover reads the snap lines at the pointer.
const NON_LINEAR_SNAPPABLE = new Set(['rectangle', 'ellipse', 'diamond', 'frame', 'magicframe', 'image', 'text']);
const NO_SNAP_OFFSET = { x: 0, y: 0 };

/**
 * handleCanvasPointerMove's snap lines at the pointer: with a shape tool and nothing being drawn, getSnapLinesAtPointer's answer is
 * kept (updateStable: a shallow-equal one keeps the old object, so only a real change updates); with any other tool, lines left are
 * cleared. Snapping to other shapes (objectsSnapModeEnabled, or Cmd/Ctrl held without the grid) is not ported: there the hover
 * leaves the state as it is rather than write lines it did not find.
 */
function hoverSnapLines(ed: Editor, event: PointerEvent): void {
	const { state, e } = ed;
	if (!state.newElement && NON_LINEAR_SNAPPABLE.has(state.activeTool.type)) {
		const held = event[e.KEYS.CTRL_OR_CMD as 'metaKey'];
		if ((state.objectsSnapModeEnabled && !held) || (!state.objectsSnapModeEnabled && held && !state.gridModeEnabled)) return;
		const offset = state.originSnapOffset && e.isShallowEqual(state.originSnapOffset, NO_SNAP_OFFSET) ? state.originSnapOffset : { ...NO_SNAP_OFFSET };
		if (state.snapLines.length === 0 && offset === state.originSnapOffset) return;
		setState(ed, { snapLines: state.snapLines.length ? [] : state.snapLines, originSnapOffset: offset });
		ed.repaint();
	} else if (!state.newElement && !state.selectedElementsAreBeingDragged && !state.selectionElement && state.snapLines.length) {
		setState(ed, { snapLines: [] });
		ed.repaint();
	}
}

/**
 * What excalidraw-app reads from IndexedDB as it starts, each through idb-keyval (which makes the database on its first read):
 * useHandleLibrary's LibraryIndexedDBAdapter.load (the library's items) and the AI dialog's TTDIndexedDBAdapter (its saved chats).
 * Library items and the AI dialog are not ported, so what they hold is not used here.
 */
function readKeptStores(): void {
	void keyvalGet('excalidraw-library-db', 'excalidraw-library-store', 'libraryData').catch(() => undefined);
	void keyvalGet('excalidraw-ttd-chats-db', 'excalidraw-ttd-chats-store', 'ttdChats').catch(() => undefined);
}

/** handleCanvasPointerMove outside the editor's own press: the next point of a line being placed, and the selection tool's hover cursor. */
function hover(ed: Editor, event: PointerEvent): void {
	if (!hoversCanvas(ed, event)) return;
	ed.host.lastPointerMoveEvent = event;
	ed.host.lastPointerMoveCoords = coords(ed, event);
	// AppPan.isNavigating: with Space held the hover and cursor are the pan's.
	if (ed.spaceHeld || ed.panning) return;
	hoverSnapLines(ed, event);
	const { newElement, selectionElement, selectedElementsAreBeingDragged, multiElement } = ed.state;
	if (!newElement && !selectionElement && !selectedElementsAreBeingDragged && !multiElement) applyForTool(ed);
	suggestBindingOnHover(ed, event);
	if (multiElement) return void linearHover(ed, event);
	suggestOutlineOnHover(ed);
	hoverCursor(ed, event);
}

// isInputLike: the text editor, an input of any type, a text area, a select, a line break.
const isInputLike = (t: Element) => (t instanceof HTMLElement && t.dataset.type === 'wysiwyg') || t instanceof HTMLBRElement || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;

/** isWritableElement: the text editor, a text area, a text-like input (not a checkbox, radio or range), a code editor. */
const WRITABLE_INPUTS = new Set(['text', 'number', 'password', 'search']);
const isWritable = (t: Element) =>
	(t instanceof HTMLElement && t.dataset.type === 'wysiwyg') || t instanceof HTMLBRElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && WRITABLE_INPUTS.has(t.type)) || t.closest('.cm-editor') !== null;

/** actionDeleteSelected: in the line editor, its selected points (none selected deletes nothing, all of them the line); else each selected element marked deleted, the selection cleared. */
function deleteSelection(ed: Editor): void {
	const { e, state } = ed;
	const editor = state.selectedLinearElement;
	if (editor?.isEditing) {
		const line = e.LinearElementEditor.getElement(editor.elementId, ed.scene.getNonDeletedElementsMap());
		const indices = editor.selectedPointsIndices;
		if (!line || indices == null) return;
		ed.store.scheduleAction(e.CaptureUpdateAction.IMMEDIATELY);
		if (indices.length >= line.points.length) {
			ed.scene.replaceAllElements(ed.scene.getElementsIncludingDeleted().map((el: El) => (el.id === line.id ? e.newElementWith(el, { isDeleted: true }) : el)));
			setState(ed, { selectedLinearElement: null });
		} else {
			e.LinearElementEditor.deletePoints(line, ed.host, indices);
			setState(ed, { selectedLinearElement: { ...editor, selectedPointsIndices: indices[0] > 0 ? [indices[0] - 1] : [0] } });
		}
		ed.repaint();
		return;
	}
	if (!e.isSomeElementSelected(ed.scene.getNonDeletedElements(), state)) return;
	ed.scene.replaceAllElements(ed.scene.getElementsIncludingDeleted().map((el: { id: string }) => (state.selectedElementIds[el.id] ? e.newElementWith(el, { isDeleted: true }) : el)));
	ed.store.scheduleAction(e.CaptureUpdateAction.IMMEDIATELY);
	setState(ed, { activeTool: e.updateActiveTool(state, { type: 'selection' }), multiElement: null, newElement: null, activeEmbeddable: null, selectedLinearElement: null, selectedElementIds: e.makeNextSelectedElementIds({}, state) });
	ed.toolChanged();
	ed.repaint();
}

/** componentDidUpdate's scrolledOutside: nothing drawn is in view though something could be (not while text is edited); the button scrolls back. */
function showScrolledOutside(ed: Editor): void {
	showDeclared(ed, 'scrolled-away', !ed.state.editingTextElement && !ed.host.visibleElements.length && ed.host.hasRenderableElements === true);
}

const PHONE_SELECTED = 'phone-shape-selected';

/** The selection's panel: the declared state for the selected type on, every other selection state off. */
function showSelection(ed: Editor): void {
	const name = selectionState(ed);
	const shownNow = () => [...ed.shown].join() + [...ed.shownVariant].join();
	const before = shownNow();
	// The desktop panel's states (the phone's compact panel is set on its own below).
	for (const shown of [...ed.shown]) if (shown.endsWith('-selected') && shown !== name && shown !== PHONE_SELECTED) showDeclared(ed, shown, false);
	// A labelled shape's state has a variant per shape, a rectangle its default.
	const shape = name === 'labelled-shape-selected' ? ed.scene.getSelectedElements(ed.state)[0]?.type : undefined;
	if (name) showDeclared(ed, name, true, shape && shape !== 'rectangle' ? shape : undefined);
	// The phone's compact panel for one selected shape (MobileToolbar's compact style panel), on a phone (the form factor, not the bar's
	// liveness: the state replaces the bar it would read).
	showDeclared(ed, PHONE_SELECTED, ed.host.editorInterface.formFactor === 'phone' && !!name && ['rectangle-selected', 'diamond-selected', 'ellipse-selected', 'labelled-shape-selected'].includes(name));
	const fill = showsFill(ed);
	for (const background of FILL_STATES) showDeclared(ed, background, fill);
	// Editing a sticky note's label shows the note's text panel.
	const editing = ed.state.editingTextElement;
	const container = editing?.containerId ? ed.scene.getNonDeletedElementsMap().get(editing.containerId) : null;
	showDeclared(ed, 'stickynote-label-editing', !!container && ed.e.isStickyNoteElement(container));
	// Markless renders the state's panel after this event; its controls then show the values.
	if (shownNow() !== before) requestAnimationFrame(() => {
		showProperties(ed);
		showArrange(ed);
	});
}

/** The dropdown layer an item sits in closed, as the dropdown part closes it on a chosen item. */
function closeDropdownOf(item: Element): void {
	const layer = item.closest('[role="menu"]') ? layerOf(item) : undefined;
	if (!layer) return;
	layer.trigger.setAttribute('aria-expanded', 'false');
	layer.trigger.setAttribute('data-state', 'closed');
	closeLayer(layer, true);
}

/** App.tsx's onKeyDown for what this editor has: finalize (Escape, Enter), delete, deselect, the lock (Q) and the tool keys. */
const ARROW_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

/** onKeyDown's arrow keys: the selection (with its bound text and frame children) moved a step, an arrow bound outside it left to its binding. */
function nudge(ed: Editor, event: KeyboardEvent): boolean {
	const { e, state, scene } = ed;
	if (!ARROW_KEYS.has(event.key) || event.ctrlKey || event.metaKey || event.altKey || state.viewModeEnabled) return false;
	const selected = scene.getSelectedElements({ selectedElementIds: state.selectedElementIds, includeBoundTextElement: true, includeElementsInFrames: true });
	const ids = new Set(selected.map((el: El) => el.id));
	const frameArrows = e.getFrameArrowIdsToReattach(selected);
	const moved = selected.filter((el: El) => !e.isBindingElement(el) || frameArrows.has(el.id) || !e.isBoundToElementNotIn(el, ids));
	const grid = ed.host.getEffectiveGridSize();
	const step = (grid && (event.shiftKey ? e.ELEMENT_TRANSLATE_AMOUNT : grid)) || (event.shiftKey ? e.ELEMENT_SHIFT_TRANSLATE_AMOUNT : e.ELEMENT_TRANSLATE_AMOUNT);
	const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
	const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
	for (const el of moved) {
		if (frameArrows.has(el.id)) continue;
		scene.mutateElement(el, { x: el.x + dx, y: el.y + dy }, { informMutation: false, isDragging: false });
		e.updateBoundElements(el, scene, { simultaneouslyUpdated: moved, renderEnvironment: ed.host.renderEnvironment });
	}
	e.moveFrameArrows(frameArrows, { x: dx, y: dy }, scene, { renderEnvironment: ed.host.renderEnvironment });
	e.removeArrowsWithoutEndInFrame(moved, scene.getNonDeletedElementsMap());
	scene.triggerUpdate();
	ed.repaint();
	return true;
}

/** onKeyUp's arrow keys: the selected arrows bound or unbound where they now are, their fixed points set again. */
function nudgeUp(ed: Editor, event: KeyboardEvent): void {
	const { e, scene } = ed;
	if (!ARROW_KEYS.has(event.key)) return;
	e.bindOrUnbindBindingElements(scene.getSelectedElements(ed.state).filter(e.isArrowElement), scene, ed.state);
	const map = scene.getNonDeletedElementsMap();
	for (const arrow of scene.getSelectedElements(ed.state).filter(e.isSimpleArrow)) {
		for (const end of ['start', 'end'] as const) {
			const binding = arrow[`${end}Binding`];
			if (binding) scene.mutateElement(arrow, { [`${end}Binding`]: { ...binding, ...e.calculateFixedPointForNonElbowArrowBinding(arrow, map.get(binding.elementId), end, map) } });
		}
	}
	setState(ed, { suggestedBinding: null });
	ed.repaint();
}

/**
 * App.onKeyDown's normalization (written for Caps Lock): a Latin letter's key in the case Shift gives it, whatever the browser reports
 * (a Cmd+Shift chord reports the lower case letter).
 */
function normalizedKey(event: KeyboardEvent): KeyboardEvent {
	const { key } = event;
	const letter = key.length === 1 && key.toLowerCase() !== key.toUpperCase() && key.toLowerCase() >= 'a' && key.toLowerCase() <= 'z';
	if (!letter || (event.shiftKey ? key === key.toUpperCase() : key === key.toLowerCase())) return event;
	return new Proxy(event, {
		get(target, prop) {
			if (prop === 'key') return event.shiftKey ? key.toUpperCase() : key.toLowerCase();
			const value = Reflect.get(target, prop, target);
			return typeof value === 'function' ? value.bind(target) : value;
		},
	});
}

/** onKeyUp's Space: the pan ends; the cursor is the tool's again (view mode keeps the grab, a drawing tool's selection is cleared). */
function spaceUp(ed: Editor): void {
	const { e, state } = ed;
	if (state.viewModeEnabled && state.activeTool.type !== 'laser') setCursor(ed, e.CURSOR_TYPE.GRAB);
	else if (state.activeTool.type === 'selection' || state.activeTool.type === 'lasso') setCursor(ed, '');
	else {
		applyForTool(ed);
		setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({}, state), selectedGroupIds: {}, editingGroupId: null, activeEmbeddable: null, showHyperlinkPopup: false });
		ed.repaint();
	}
	ed.spaceHeld = false;
}

function keyDown(ed: Editor, original: KeyboardEvent): boolean {
	const event = normalizedKey(original);
	const { e, state } = ed;
	const key = event.key.toLowerCase();
	if (dialogKey(ed, event)) return true;
	// Shape switching: Tab with the focus on the container stays there (prevented). The panel it opens for a selection whose type can
	// change (convertElementTypePopupAtom) is not ported.
	if (event.key === e.KEYS.TAB && document.activeElement === ed.container) return true;
	// The flowchart's keys: Cmd/Ctrl+arrows add pending nodes, Alt+arrows walk the chart, Escape cancels (committed on key up).
	if (ed.host.flowchart.handleKeyEvent(event)) {
		ed.repaint();
		return true;
	}
	// Alt held with the bucket fill: a temporary eye dropper, closed on its release.
	if (event.key === e.KEYS.ALT && state.activeTool.type === 'bucketfill') {
		openTemporaryEyeDropper(ed);
		return true;
	}
	// Cmd/Ctrl held turns binding the other way from the preference (so an arrow drawn with it held does not bind), until its release.
	if (event[e.KEYS.CTRL_OR_CMD as 'metaKey' | 'ctrlKey'] && !event.repeat && !state.viewModeEnabled) setState(ed, { isBindingEnabled: state.bindingPreference !== 'enabled' });
	// The paste event that follows does the paste; the key only says whether it is plain, and goes on to the actions (Cmd+Alt+V pastes styles).
	if (event[e.KEYS.CTRL_OR_CMD as 'metaKey' | 'ctrlKey'] && key === e.KEYS.V) pasteShortcut(event);
	// actionUndo and actionRedo do not run in view mode (viewMode: false).
	if (event[e.KEYS.CTRL_OR_CMD as 'metaKey' | 'ctrlKey'] && (key === 'z' || (key === 'y' && !event.shiftKey)) && !state.viewModeEnabled) {
		travel(ed, key === 'y' || event.shiftKey ? 'redo' : 'undo');
		return true;
	}
	const step = zoomForKey(ed, event);
	if (step) {
		zoom(ed, step);
		return true;
	}
	if (isThemeKey(ed, event)) {
		toggleTheme(ed);
		return true;
	}
	if (fileKey(ed, event)) return true;
	// actionLink, actionCut and actionDeleteSelected do not run in view mode.
	if (linkForKey(ed, event) && !state.viewModeEnabled) return openLink(ed);
	if (cutForKey(ed, event) && !state.viewModeEnabled) {
		cut(ed, null);
		return true;
	}
	// maybeHandlePageScrollKeyDown: PgUp/PgDn scroll a screen up or down, with Shift left or right.
	if (event.key === e.KEYS.PAGE_UP || event.key === e.KEYS.PAGE_DOWN) {
		const offset = ((event.shiftKey ? state.width : state.height) / state.zoom.value) * (event.key === e.KEYS.PAGE_DOWN ? -1 : 1);
		ed.host.viewport.translate((s: AppState) => (event.shiftKey ? { scrollX: s.scrollX + offset } : { scrollY: s.scrollY + offset }));
		return true;
	}
	const action = actionForKey(ed, event, [...Object.values(ed.properties), ...Object.values(ed.arrange), searchAction(ed)]);
	if (action) {
		runAction(ed, action);
		return true;
	}
	const fit = fitForKey(ed, event);
	if (fit !== undefined) {
		zoomToFit(ed, fit);
		return true;
	}
	if ((event.key === 'Escape' || event.key === 'Enter') && state.multiElement) {
		finalize(ed);
		return true;
	}
	if (cropKey(ed, event)) return true;
	if (enterKey(ed, event)) return true;
	if (nudge(ed, event)) return true;
	if ((event.key === 'Delete' || event.key === 'Backspace') && !state.viewModeEnabled && (state.selectedLinearElement?.isEditing || e.isSomeElementSelected(ed.scene.getNonDeletedElements(), state))) {
		ed.deleteSelection();
		return true;
	}
	if (event.key === 'Escape') {
		if (state.newElement || state.multiElement) return false;
		if (state.activeTool.type === 'selection' && !state.selectedLinearElement && !e.isSomeElementSelected(ed.scene.getNonDeletedElements(), state)) return false;
		const activeTool = TOOLS[state.activeTool.type]?.toggle ? e.updateActiveTool(state, { ...(state.activeTool.lastActiveTool || { type: 'selection' }), lastActiveTool: null }) : e.updateActiveTool(state, { type: 'selection' });
		ed.store.scheduleAction(e.CaptureUpdateAction.IMMEDIATELY);
		setState(ed, { contextMenu: null, activeEmbeddable: null, activeTool, editingGroupId: null, selectedElementIds: e.makeNextSelectedElementIds({}, state), selectedGroupIds: {}, selectedLinearElement: null, selectionElement: null, suggestedBinding: null, frameToHighlight: null });
		applyForTool(ed);
		ed.toolChanged();
		ed.repaint();
		return true;
	}
	// Space held turns a main-button drag into a pan (AppPan.setSpaceHeld), with the grab cursor.
	if (event.key === e.KEYS.SPACE && ed.gesture.pointers.size === 0) {
		ed.spaceHeld = true;
		setCursor(ed, e.CURSOR_TYPE.GRAB);
		return true;
	}
	if (event.ctrlKey || event.altKey || event.metaKey || state.newElement || state.selectionElement || state.selectedElementsAreBeingDragged) return false;
	if (event.key.toLowerCase() === 'q' && !event.shiftKey) {
		toggleLock(ed);
		return true;
	}
	const tool = toolForKey(event);
	// B again with the bucket fill steps its color.
	if (tool === 'bucketfill' && state.activeTool.type === 'bucketfill') {
		cycleBackgroundColor(ed);
		return true;
	}
	if (!tool) {
		// The eye dropper: Shift+S picks a stroke, I or Shift+G a background (not in view mode).
		const picking = key === 's' && event.shiftKey ? 'stroke' : event.key === 'i' || (key === 'g' && event.shiftKey) ? 'background' : null;
		if (picking && !state.viewModeEnabled) {
			openEyeDropper(ed, picking);
			return true;
		}
		return pickerKey(ed, event);
	}
	setActiveTool(ed, tool, true);
	return true;
}

async function start(container: HTMLElement, canvas: HTMLCanvasElement, interactive: HTMLCanvasElement, load: () => Promise<Engine>): Promise<void> {
	const e = await load();
	const missing = ENGINE_NAMES.filter((name) => e[name] === undefined);
	if (missing.length) throw new Error(`the engine module lacks ${missing.join(', ')}`);
	// The engine's modules run in the task their import resolved in: the editor starts in a task of its own.
	await new Promise((resolve) => setTimeout(resolve));
	const scene = new e.Scene();
	const host: Record<string, unknown> = {
		scene,
		renderEnvironment: undefined,
		ownerWindow: window,
		editorInterface: { formFactor: 'desktop', desktopUIMode: 'full', userAgent: e.createUserAgentDescriptor(navigator.userAgent), isTouchScreen: false, canFitSidebar: true, isLandscape: true },
		visibleElements: [],
		bindModeHandler: null,
		lastPointerMoveCoords: null,
		lastPointerMoveEvent: null,
		lastViewportPosition: { x: 0, y: 0 },
	};
	const ed: Editor = {
		id: e.randomId(),
		container,
		canvas,
		interactive,
		e,
		scene,
		renderer: new e.Renderer(scene),
		rc: e.rough.canvas(canvas),
		host,
		state: { ...e.getDefaultAppState() },
		pendingErasure: new Set(),
		gesture: newGesture(),
		properties: propertyActions(e),
		arrange: arrangeActions(e),
		shown: new Set(),
		files: {},
		imageCache: new Map(),
		shownVariant: new Map(),
		deleteSelection: () => deleteSelection(ed),
		repaint: () => {
			didUpdate(ed);
			if (ed.store) commit(ed);
			// componentDidUpdate's onChange: once per update of the app's state or scene, not per frame drawn.
			const nonce = ed.scene.getSceneNonce();
			if (ed.state !== ed.updated?.state || nonce !== ed.updated.nonce) {
				// AppStateObserver flushes after the update is on the page (componentDidUpdate): after this frame's writes.
				if (ed.updated && !ed.unflushed) ed.unflushed = ed.updated.state;
				ed.updated = { state: ed.state, nonce };
				ed.save?.();
				showFontRows(ed);
				showExport(ed);
			}
			ed.frame ??= requestAnimationFrame(() => {
				ed.frame = undefined;
				paint(ed);
				showFormFactor(ed);
				showSidebarDock(ed);
				showSidebar(ed);
				showBrowseLink(ed);
				showMinimap(ed);
				showScrolledOutside(ed);
				// An @if arm Markless rendered again holds its captured attributes: the tool's look is written again.
				showTool(ed);
				showViewMode(ed);
				showPhone(ed);
				keepCursor(ed);
				showHint(ed);
				showZoom(ed);
				showTheme(ed);
				showMenus(ed);
				showSelection(ed);
				showContextMenu(ed);
				showProperties(ed);
				showArrange(ed);
				showFontPicks(ed);
				showLink(ed);
				followScene(ed);
				showFrameNames(ed);
				const unflushed = ed.unflushed;
				ed.unflushed = undefined;
				if (unflushed) ed.flushState?.(unflushed);
			});
		},
		toolChanged: () => showState(ed),
	};
	Object.defineProperty(host, 'state', { get: () => ed.state });
	// App's appStateObserver: onStateChange's subscribers hear of an update's changed keys after it, as componentDidUpdate flushes it.
	const observer = new e.AppStateObserver(() => ed.state);
	host.onStateChange = observer.onStateChange;
	ed.flushState = (previous) => observer.flush(previous);
	// App's renderInteractiveSceneCallback: a throttled image cache refresh, with no image elements in this editor to refresh.
	host.scheduleImageRefresh = e.throttle(() => {}, e.IMAGE_RENDER_TIMEOUT);
	host.getEffectiveGridSize = () => (ed.state.gridModeEnabled ? ed.state.gridSize : null);
	// What AppArrowText and LinearElementEditor ask App for: hits, the cursor and state.
	Object.assign(host, {
		getElementAtPosition: (x: number, y: number, options?: { includeLockedElements?: boolean }) => elementAt(ed, x, y, elementsAt(ed, x, y, false, options?.includeLockedElements)),
		getElementsAtPosition: (x: number, y: number) => elementsAt(ed, x, y),
		hitElement: (x: number, y: number, element: El) => hitElement(ed, x, y, element),
		cursor: { set: (cursor: string) => setCursor(ed, cursor) },
		// this.setState, with an updater as React takes one.
		setState: (update: Record<string, unknown> | ((state: AppState) => Record<string, unknown>)) => setState(ed, typeof update === 'function' ? update(ed.state) : update),
		// What AppFlowchart asks App for: inserting its nodes, revealing them, a render, an action's result.
		insertNewElements: (elements: readonly El[]) => {
			if (elements.length) ed.scene.insertElementsAtIndex(elements, null);
		},
		revealIfHidden: (elements: El[]) => {
			const dpr = window.devicePixelRatio;
			const { offsetLeft, offsetTop, scrollX, scrollY, zoom } = ed.state;
			if (!elements.length || e.isElementCompletelyInViewport(elements, ed.canvas.width / dpr, ed.canvas.height / dpr, { offsetLeft, offsetTop, scrollX, scrollY, zoom }, ed.scene.getNonDeletedElementsMap(), (host.viewport as El).getOffsets())) return;
			(host.viewport as El).setViewport({ target: e.getCommonBounds(elements), fit: 'scale-down', animation: { duration: 300 }, offsets: { ui: true } });
		},
		triggerRender: (force?: boolean) => {
			if (force === true) ed.scene.triggerUpdate();
			ed.repaint();
		},
		syncActionResult: (result: ActionResult) => syncActionResult(ed, result),
	});
	host.arrowText = new e.AppArrowText(host);
	host.wrap = new e.AppWrap(host);
	host.flowchart = new e.AppFlowchart(host);
	host.interactiveCanvas = interactive;
	host.lassoTrail = new e.LassoTrail(host);
	host.text = appText(ed);
	host.dismissLinearEditor = () => setTimeout(() => {
		if (ed.state.selectedLinearElement?.isEditing) setState(ed, { selectedLinearElement: { ...ed.state.selectedLinearElement, isEditing: false } });
	});
	editors.set(container, ed);
	mirrorRootOnCopies(ed);
	const saved = restoreSaved(ed);
	startHistory(ed);
	scene.replaceAllElements(saved.elements);
	setState(ed, { ...saved.appState, name: saved.appState.name ?? `${e.t('labels.untitled')}-${e.getDateTime()}` });
	ed.store!.scheduleAction(e.CaptureUpdateAction.NEVER);
	refreshEditorInterface(ed);
	startViewport(ed);
	ed.eraserTrail = new e.EraserTrail(host);
	// The eraser's, the lasso's and the autoshape sketch's trails draw in the one layer, as both draw in SVGLayer's svg upstream.
	const trails = trailLayer(container);
	ed.eraserTrail.start(trails);
	ed.host.lassoTrail.start(trails);
	drawShapeTrail(ed).start(trails);
	startFonts(ed);
	await document.fonts.load('20px Excalifont').catch(() => []);
	layout(ed);
	startSaving(ed);
	void restoreFiles(ed);
	readKeptStores();
	startTabSync(ed);
	startClipboard(ed);
	followMainMenu(ed);
	followDropdownFocus(ed);
	followSidebarTabFocus(ed);
	followMainMenuEscape(ed);
	followPopups(ed);
	keepFocusInPicker(ed);
	followContextMenu(ed);
	if (localStorage.getItem(e.STORAGE_KEYS.LOCAL_STORAGE_THEME) === 'system') followSystem(ed);
	// The first update's rules before the page is written: the welcome screen the markup shows is not hidden for a frame.
	didUpdate(ed);
	showState(ed);
	showSavedSidebar(ed);
	showSavedMenu(ed);
	void startLanguage(ed);
	// App.tsx applies a tool's cursor when the tool changes or the pointer moves, not to the tool a reload restores.
	setCursor(ed, '');
	ed.repaint();
	interactive.addEventListener('pointermove', (event) => {
		savePointer(ed, event);
		gestureMove(ed, event);
		hover(ed, event);
	});
	// FontPickerListItem's onMouseMove and the popover's onPointerLeave.
	document.addEventListener('pointermove', (event) => fontPointer(ed, event));
	document.addEventListener('pointerout', (event) => fontPointer(ed, event));
	document.addEventListener('pointerdown', (event) => {
		contextMenuPointerDown(ed, event.target);
		sidebarPointerDown(ed, event.target);
	});
	// A declared list's row picked: its container answers the click or Enter with mmpick.
	document.addEventListener('mmpick', (event) => {
		const { name, key } = (event as CustomEvent<{ name: string; key: string }>).detail;
		if (name === 'command-palette-results') palettePick(ed, key);
		else if (name === 'find-on-canvas-results') searchPick(ed, key);
	});
	// ColorInput stops Escape at the hex input, so the picker's popover (whose Root only opens on a change, never closes) stays open: the
	// popover layer listens for Escape on the document's capture, so the key is stopped before it, as the window sees it first (an open
	// dropdown menu still takes it, as its own capture listener does).
	window.addEventListener('keydown', (event) => {
		if (event.target instanceof Element && escapeStaysInHex(event.target, event)) event.stopPropagation();
	}, true);
	// App's onKeyUp, on the document as App listens.
	document.addEventListener('keyup', (event) => {
		if (event.key === ed.e.KEYS.SPACE) spaceUp(ed);
		if (event.key === ed.e.KEYS.ALT) closeTemporaryEyeDropper(ed);
		if (!event[ed.e.KEYS.CTRL_OR_CMD as 'metaKey' | 'ctrlKey']) bindingAsPreferred(ed);
		ed.host.flowchart.handleKeyEvent(event);
		ed.repaint();
		if (!(event.target instanceof Element) || !isWritable(event.target)) nudgeUp(ed, event);
	});
	document.addEventListener('pointerup', (event) => {
		pointerRemovedForMenu();
		gestureUp(ed, event);
	});
	// The container's onDrop: a file dropped on the editor (the drop is let through by onDragOver).
	container.addEventListener('dragover', (event) => event.preventDefault());
	container.addEventListener('drop', (event) => {
		if (!ed.state.viewModeEnabled) void dropFile(ed, event);
	});
	interactive.addEventListener('touchmove', touchMovedForMenu);
	interactive.addEventListener('touchstart', (event) => touchStart(ed, event), { passive: false });
	interactive.addEventListener('touchend', (event) => {
		resetMenuTimer();
		touchEnd(ed, event);
	});
	interactive.addEventListener('pointercancel', (event) => {
		pointerRemovedForMenu();
		gestureUp(ed, event);
		ed.endSession?.(event);
	});
	interactive.addEventListener('click', (event) => canvasClick(ed, event));
	interactive.addEventListener('dblclick', (event) => canvasDoubleClick(ed, event));
	// componentDidMount's focusContainer: the app is mounted with autoFocus.
	container.focus();
	new ResizeObserver(() => {
		refreshEditorInterface(ed);
		layout(ed);
		paint(ed);
	}).observe(container);
	paint(ed);
	await replay(ed, pointerDown, canvasClick);
}

/** What the page shows of the editor's state: the toolbar and cursor, the hint line, the zoom, the theme. */
function showState(ed: Editor): void {
	showTool(ed);
	showPhone(ed);
	showHint(ed);
	showZoom(ed);
	showTheme(ed);
}

/** SVGLayer's svg, which the eraser and lasso trails draw in, kept off the page Markless renders and laid over the canvas. */
function trailLayer(container: HTMLElement): SVGSVGElement {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	const place = () => {
		const { left, top, width, height } = container.getBoundingClientRect();
		Object.assign(svg.style, { position: 'fixed', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, pointerEvents: 'none', zIndex: getComputedStyle(container).getPropertyValue('--zIndex-svgLayer') || '3' });
	};
	place();
	new ResizeObserver(place).observe(container);
	document.documentElement.append(svg);
	return svg;
}

function editorOf(target: Element): Editor | undefined {
	const container = target.closest<HTMLElement>(CONTAINER);
	if (!container) return undefined;
	// A layer served as a file is mounted at the end of the body inside a copy of the editor's container (data-mm-ancestor):
	// it belongs to the page's editor, as the layers written after the page root do.
	return editors.get(container) ?? (container.hasAttribute('data-mm-ancestor') ? editors.values().next().value : undefined);
}

// The Preferences submenu and the dialogs are written after the page root, outside every editor: they belong to the page's one editor.
const pageEditor = (target: Element): Editor | undefined => editorOf(target) ?? editors.values().next().value;

const starting = new WeakSet<HTMLElement>();

/**
 * The editor a use is for while its engine has not arrived: the one whose canvas the target is beside, else the page's first. A
 * layer's copy of the editor's container (a menu, a popover) holds no canvas and starts no editor.
 */
function waiting(target: Element): HTMLElement | undefined {
	const own = target.closest<HTMLElement>(CONTAINER);
	const container = (own?.querySelector(INTERACTIVE) ? own : document.querySelector(INTERACTIVE)?.closest<HTMLElement>(CONTAINER)) ?? undefined;
	return container && holding(container) ? container : undefined;
}

// Excalidraw's DropdownMenu triggers (the main menu, More tools) and the keys Radix's trigger takes.
const DROPDOWN_TRIGGER = '.dropdown-menu-button[aria-haspopup="menu"], .App-toolbar__extra-tools-trigger[aria-haspopup="menu"]';
const OPEN_KEYS = new Set(['Enter', ' ', 'ArrowDown']);
// The keys the trigger took: prevented, and still the app's own keydown's.
const triggerTook = new WeakSet<Event>();

/** The editor's part: `load` imports the engine module, so the engine is fetched only when a page shows the canvas. */
export function editor(load: () => Promise<Engine>): Part {
	const part: Part = {
		mount(el) {
			const container = el.closest<HTMLElement>(CONTAINER);
			if (!container || starting.has(container)) return;
			const canvas = container.querySelector<HTMLCanvasElement>(STATIC);
			const interactive = container.querySelector<HTMLCanvasElement>(INTERACTIVE);
			if (!canvas || !interactive) return;
			starting.add(container);
			void start(container, canvas, interactive, load);
		},
		click(target, event) {
			const early = target.closest(CONTAINER)?.querySelector(INTERACTIVE) && waiting(target);
			if (early && holdPressClick(event)) return false;
			if (early && target.closest('button[data-testid^="toolbar-"]')) {
				hold(early, () => part.click!(target, event));
				return false;
			}
			const contextEditor = editorOf(target);
			if (contextEditor && (contextMenuClick(contextEditor, target, event) || phoneToolClick(contextEditor, target) || phoneExtraToolsClick(contextEditor, target))) return true;
			const popoverEditor = pageEditor(target);
			if (popoverEditor && exportClick(popoverEditor, target)) return true;
			if (popoverEditor && popoverToggleClick(popoverEditor, target)) return true;
			if (popoverEditor && fontRowClick(popoverEditor, target)) return true;
			// actionToggleMinimap's onSelect hides the tooltip only as the minimap opens (it would cover it); closing it leaves the tooltip.
			if (popoverEditor && target.closest('.minimap-toggle') && !popoverEditor.state.minimapEnabled) hideTooltip();
			if (popoverEditor && minimapClick(popoverEditor, target)) return true;
			if (popoverEditor && moreOptionsClick(popoverEditor, target)) return true;
			if (popoverEditor && popoverClick(popoverEditor, target)) return true;
			const panelEditor = editorOf(target);
			if (panelEditor && fontPickClick(panelEditor, target)) return true;
			if (panelEditor && panelClick(panelEditor, target, event)) return true;
			if (panelEditor && isLinkButton(panelEditor, target)) {
				openLink(panelEditor);
				return true;
			}
			const arrangeButton = panelEditor && target.closest('.selected-shape-actions button[aria-label]');
			const arranged = arrangeButton && arrangeForButton(panelEditor, arrangeButton);
			if (arranged) {
				runAction(panelEditor, arranged);
				return true;
			}
			const menuEditor = pageEditor(target);
			const dialog = menuEditor && dialogClick(menuEditor, target);
			if (dialog) return !dialog.close;
			const chosen = menuEditor && menuClick(menuEditor, target);
			if (chosen) return !chosen.close;
			const back = target.closest('button.scroll-back-to-content');
			const backEditor = back && editorOf(back);
			if (backEditor) {
				setState(backEditor, backEditor.e.getScrollToContentState(backEditor.scene.getNonDeletedElements(), backEditor.state));
				backEditor.repaint();
				return true;
			}
			const step = target.closest('button[data-testid="button-undo"], button[data-testid="button-redo"]');
			const stepEditor = step && editorOf(step);
			if (step && stepEditor) {
				travel(stepEditor, step.getAttribute('data-testid') === 'button-undo' ? 'undo' : 'redo');
				return true;
			}
			const extraEditor = editorOf(target);
			if (extraEditor) extraToolsClick(extraEditor, target);
			// The page may render the pressed button's content again (a toggle's @if) before the click reaches the document.
			const button = target.closest('button[data-testid^="toolbar-"]') ?? event.composedPath().find((node): node is Element => node instanceof Element && node.matches('button[data-testid^="toolbar-"]'));
			const name = button?.getAttribute('data-testid')?.slice('toolbar-'.length);
			const ed = button && editorOf(button);
			if (!ed || !name) return false;
			// ExtraToolsDropdown's Mermaid item carries the embeddable test id but opens the Text to diagram dialog (not ported here).
			if (button.textContent?.trim() === ed.e.t('toolBar.mermaidToExcalidraw')) {
				closeDropdownOf(button);
				return true;
			}
			if (name === 'lock') toggleLock(ed);
			// LaserPointerButton (LayerUI, while collaborating): its onChange chooses the laser.
			else if (name === 'LaserPointer') setActiveTool(ed, 'laser');
			// SelectionToolButton: a pointer click on it while the selection tool is active switches to lasso (keyboard activation stays).
			else if (name === 'selection' && ed.state.activeTool.type === 'selection' && event instanceof MouseEvent && event.detail > 0) setActiveTool(ed, 'lasso');
			// createToolButton's onSelect: the tool already active is not chosen again.
			else if (TOOLS[name] && name !== 'selection' && ed.state.activeTool.type === name) return true;
			else if (TOOLS[name]) setActiveTool(ed, name);
			else return false;
			// A tool chosen from a dropdown (More tools): DropdownMenu's item onSelect closes it.
			closeDropdownOf(button);
			// setActiveTool's focusContainer when the pressed tool icon has the focus; LockButton's toggleLock focuses nothing.
			if (name !== 'lock') ed.container.focus();
			return true;
		},
		shortcut(target, event) {
			// App.onKeyDown takes Escape from inputs too, and a layer closing on it does not stop it.
			// App.onKeyDown does not look at defaultPrevented: what Radix's trigger took (an arrow nudging the scene) still reaches it.
			if (event.key !== 'Escape' && ((event.defaultPrevented && !triggerTook.has(event)) || isWritable(target))) return;
			// ...nor arrows from any input-like control (isInputLike: a range, a checkbox, a select too): they move between its values.
			if (ARROW_KEYS.has(event.key) && isInputLike(target)) return;
			// Picker's colorPickerKeyNavHandler handles Escape inside the palette and stops it; ColorInput stops every key but Tab.
			if (hexInputKeeps(target, event)) return;
			if (event.key === 'Escape' && target.closest('.color-picker-content')) return;
			// FontPickerList's onKeyDown takes Escape wherever the focus is in its popup (fontPickerKeyHandler) and stops it.
			if (event.key === 'Escape' && target.closest('.properties-content')?.querySelector('.FontPicker__search')) return;
			// DropdownMenuContent stops Escape while open: only the menu closes, and the focus it held falls to the body as it unmounts.
			if (event.key === 'Escape' && target.closest('.dropdown-menu')) {
				requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur());
				return;
			}
			const early = waiting(target);
			if (early) return hold(early, () => part.shortcut!(target, event));
			const ed = editorOf(target) ?? editors.values().next().value;
			if (ed && paletteEarlyKey(ed, event)) return;
			if (ed && keyDown(ed, event)) event.preventDefault();
		},
		input(target) {
			const ed = pageEditor(target);
			return ed ? sessionInput(ed, target) || exportInput(ed, target) || fontSearchInput(ed, target) || languageInput(ed, target) || paletteInput(ed, target) || searchInput(ed, target) || popoverInput(ed, target) || panelInput(ed, target) || menuInput(ed, target) : false;
		},
		keydown(target, event) {
			// DropdownMenuTrigger: Radix's trigger takes Enter, Space and ArrowDown (preventDefault) to toggle a menu whose open state
			// the app owns and whose change it does not take, so the keys open nothing; the app's own keydown still sees them.
			if (OPEN_KEYS.has(event.key) && target.matches(DROPDOWN_TRIGGER) && editorOf(target)) {
				event.preventDefault();
				triggerTook.add(event);
				return true;
			}
			const linkEditor = editorOf(target);
			if (linkEditor && linkKey(linkEditor, target, event)) return true;
			if (linkEditor && searchKey(linkEditor, target, event)) return true;
			if (linkEditor && sidebarTabKey(linkEditor, target, event)) return true;
			const fontEditor = pageEditor(target);
			if (fontEditor && pickerNavKey(fontEditor, target, event)) return true;
			if (fontEditor && iconPickerKey(fontEditor, target, event)) return true;
			if (fontEditor && fontPickerKey(fontEditor, target, event)) return true;
			const ed = target.closest('.Modal') ? pageEditor(target) : undefined;
			if (ed && paletteKey(ed, event)) return true;
			if (ed === undefined || event.key !== 'Escape' || !dialogKey(ed, event)) return false;
			// Modal's handleKeydown: the Escape that closes it goes no further.
			event.stopPropagation();
			return true;
		},
		contextmenu(target, event) {
			// ContextMenu's list keeps the browser's menu away; the canvas opens the app's (handleCanvasContextMenu).
			if (target.closest('.context-menu')) {
				event.preventDefault();
				return true;
			}
			const early = target.matches(INTERACTIVE) ? waiting(target) : undefined;
			if (early) {
				event.preventDefault();
				hold(early, () => part.contextmenu!(target, event));
				return true;
			}
			const ed = target.matches(INTERACTIVE) ? editorOf(target) : undefined;
			if (!ed) return false;
			event.preventDefault();
			// A context menu during a press (a touch long press) is no bucket click.
			cancelBucket(ed);
			if (!consumesContextMenuEvent()) openContextMenu(ed, { clientX: event.clientX, clientY: event.clientY, button: event.button, pointerType: (event as PointerEvent).pointerType });
			return true;
		},
		pointerover(target) {
			const ed = pageEditor(target);
			if (ed) tooltipOver(ed, target);
			return ed ? paletteHover(ed, target) : false;
		},
		pointerout(target, event) {
			tooltipOut(target, (event as PointerEvent).relatedTarget);
			const early = target.matches(INTERACTIVE) ? waiting(target) : undefined;
			return early ? holdPressOut(event) : false;
		},
		pointerdown(target, event) {
			if (!target.matches(INTERACTIVE) && !isFrameName(target)) return false;
			const early = waiting(target);
			if (early) {
				holdPress(early, event);
				return true;
			}
			const ed = editorOf(target);
			return ed ? pointerDown(ed, event) : false;
		},
	};
	return part;
}
