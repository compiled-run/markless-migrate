// What every piece of the editor shares: the engine's names, the editor's state (App.tsx's fields) and a pointer session.
import type { Gesture } from './gesture.ts';
import type { Action } from './menus.ts';

/** The names the controller calls from Excalidraw's packages; the port's engine module exports exactly these. */
export const ENGINE_NAMES = [
	'Scene', 'Renderer', 'LinearElementEditor', 'EraserTrail', 'rough', 'AppFonts', 'throttle', 'IMAGE_RENDER_TIMEOUT', 'TOUCH_CTX_MENU_TIMEOUT', 'TAP_TWICE_TIMEOUT', 'FONT_FAMILY', 'DEFAULT_FONT_FAMILY', 'isFontMetadataAvailable', 'getFontFamilyString',
	'getDefaultAppState', 'updateActiveTool', 'renderStaticScene', 'renderInteractiveScene', 'renderNewElementScene', 'getSelectionColor',
	'newElement', 'newLinearElement', 'newArrowElement', 'newFreeDrawElement', 'newTextElement', 'newElementWith', 'dragNewElement',
	'getNormalizedDimensions', 'isInvisiblySmallElement', 'isUsingAdaptiveRadius', 'isLinearElement', 'isTextElement', 'isBindingElement', 'isElbowArrow',
	'hitElementItself', 'hitElementBoundingBox', 'hitElementBoundingBoxOnly', 'hasBoundingBox', 'getElementWithTransformHandleType', 'getTransformHandleTypeFromCoords',
	'getResizeOffsetXY', 'getResizeArrowDirection', 'transformElements', 'dragSelectedElements', 'getDragOffsetXY', 'getCommonBounds',
	'getElementsWithinSelection', 'getSelectedElements', 'isSomeElementSelected', 'makeNextSelectedElementIds', 'deepCopyElement', 'getCursorForResizingElement',
	'bindOrUnbindBindingElement', 'refreshTextDimensions', 'getMinTextElementWidth', 'getLineHeightInPx', 'getLineHeight', 'getFontString',
	'ROUNDNESS', 'ARROW_TYPE', 'CURSOR_TYPE', 'DEFAULT_STROKE_STREAMLINE', 'DEFAULT_COLLISION_THRESHOLD', 'DRAGGING_THRESHOLD', 'MINIMUM_ARROW_SIZE', 'TEXT_AUTOWRAP_THRESHOLD',
	'getGridPoint', 'getStrokeWidthByKey', 'shouldMaintainAspectRatio', 'shouldResizeFromCenter', 'shouldRotateWithDiscreteAngle', 'viewportCoordsToSceneCoords', 'sceneCoordsToViewportCoords',
	'throttleRAF', 'createUserAgentDescriptor', 'pointFrom', 'pointDistance',
	'isLineElement', 'isFreeDrawElement', 'isPathALoop', 'isValidPolygon', 'arrayToMap', 'DEFAULT_STROKE_STREAMLINE_PRECISE', 'DEFAULT_TRANSFORM_HANDLE_SPACING', 'LINE_CONFIRM_THRESHOLD',
	'KEYS', 'Store', 'History', 'CaptureUpdateAction', 'orderByFractionalIndex', 'isShallowEqual',
	'restoreElements', 'restoreAppState', 'clearAppStateForLocalStorage', 'getNonDeletedElements', 'debounce', 'STORAGE_KEYS', 'SAVE_TO_LOCAL_STORAGE_TIMEOUT',
	'updateBrowserStateVersion', 'VERSIONS', 'getRandomUsername', 'DEFAULT_SIDEBAR', 'CANVAS_SEARCH_TAB', 'LIBRARY_SIDEBAR_TAB', 'THEME', 'MIME_TYPES', 'CODES',
	'AppViewport', 'AppWheel', 'AppArrowText', 'AppWrap', 'AppFlowchart', 'LassoTrail', 'getUncroppedWidthAndHeight', 'vector', 'vectorFromPoint', 'vectorNormalize', 'vectorSubtract', 'vectorDot', 'DrawShapeTrail', 'convertToShape', 'convertToShapeHandlePointerMoveFromPointerDown', 'updateBoundPoint', 'handleFocusPointPointerDown', 'handleFocusPointDrag', 'handleFocusPointPointerUp', 'handleFocusPointHover', 'isSimpleArrow', 'advanceDuplicatedListMarkers', 'applyListMarkerAdvances', 'isBindableElement', 'getFrameArrowIdsToReattach', 'isBoundToElementNotIn', 'moveFrameArrows', 'removeArrowsWithoutEndInFrame', 'bindOrUnbindBindingElements', 'calculateFixedPointForNonElbowArrowBinding', 'ELEMENT_TRANSLATE_AMOUNT', 'ELEMENT_SHIFT_TRANSLATE_AMOUNT', 'DEFAULT_EXPORT_PADDING', 'exportScene', 'getExportConfigFromAppState', 'prepareElementsForExport', 'exportCanvas', 'saveAsJSON', 'loadFromJSON', 'nativeFileSystemSupported', 'DEFAULT_IMAGE_OPTIONS', 'updateImageCache', 'positionElementsOnGrid', 'newImageElement', 'normalizeSVG', 'getInitializedImageElements', 'isImageElement', 'getFrameChildrenInsertionIndex', 'cropElement', 'uncropElementSides', 'IMAGE_MIME_TYPES', 'cloneJSON', 'generateIdFromFile', 'resizeImageFile', 'getDataURL', 'getDataURL_sync', 'SVGStringToFile', 'isSupportedImageFile', 'dataURLToString', 'fileOpen', 'computeBucketFillPolygon', 'getCommonFrameId', 'isElementInFrame', 'isBucketFillCompatible', 'isRestylableFill', 'ShapeCache', 'BUCKET_FILL_BACKGROUND_PICKS', 'COLOR_PALETTE', 'removeDarkModeFilter', 'rgbToHex', 'getSizeFromPoints', 'clamp', 'loadSceneOrLibraryFromBlob', 'normalizeFile', 'syncInvalidIndices', 'wrapText', 'getTextAnchorRatios', 'newFrameElement', 'getElementsInNewFrame', 'addElementsToFrame', 'getFrameLikeTitle', 'isElementInViewport', 'isFrameClippable', 'isCursorInFrame', 'getHoveredElementForBinding', 'getSnapOutlineMidPoint', 'isPointInElement', 'isBindingEnabled', 'isBindingElementType', 'isImageFileHandle', 'getViewportForZoomWithScrollConstraints', 'getNormalizedZoom', 'ZOOM_STEP',
	't', 'getShortcutKey', 'getDateTime', 'isArrowElement', 'isTextBindableContainer', 'isFlowchartNodeElement',
	'zoomToFitBounds', 'constrainScrollState', 'resolveInputDevice',
	'actionToggleGridMode', 'actionToggleObjectsSnapMode', 'actionToggleArrowBinding', 'actionToggleMidpointSnapping', 'actionToggleShowHints',
	'isStickyNoteElement', 'normalizeStickyNote', 'syncStickyNoteInk', 'hasStrokeColor', 'hasFillStyle', 'hasBackground', 'getColorUpdate', 'getColorTargetElement', 'canBecomePolygon', 'toggleLinePolygonState',
	'getBaseFontSize', 'getBaseFontSizeUpdate', 'getBoundTextElement', 'redrawTextBoundingBox', 'updateBoundElements', 'getTargetElements',
	'updateElbowArrowPoints', 'calculateFixedPointForElbowArrowBinding', 'bindBindingElement',
	'isTransparent', 'isColorDark', 'applyDarkModeFilter', 'COLOR_OUTLINE_CONTRAST_THRESHOLD', 'STROKE_WIDTH_KEYS', 'FONT_SIZES', 'DEFAULT_FONT_SIZE', 'randomInteger', 'reduceToCommonValue', 'invariant',
	'resolveColorTarget', 'getColorTargetAppStateUpdates',
	'moveOneLeft', 'moveOneRight', 'moveAllLeft', 'moveAllRight', 'isDarwin', 'duplicateElements', 'syncMovedIndices', 'DEFAULT_GRID_SIZE',
	'getSelectionStateForElements', 'showSelectedShapeActions', 'normalizeInputColor',
	'alignElements', 'distributeElements', 'updateFrameMembershipOfSelectedElements', 'getSelectedElementsByGroup', 'isFrameLikeElement', 'getRootElements', 'getSelectedGroupIds',
	'getElementsInGroup', 'addToGroup', 'selectGroup', 'isElementInGroup', 'frameAndChildrenSelectedTogether', 'groupByFrameLikes', 'removeElementsFromFrame', 'removeFromSelectedGroups',
	'selectGroupsForSelectedElements', 'isBoundToContainer', 'getFrameLikeElements', 'replaceAllElementsInFrame', 'getElementsInResizingFrame', 'randomId',
	'getContainingFrame', 'mutateElement', 'isInitializedImageElement', 'EXPORT_DATA_TYPES', 'isWritableElement', 'excludeElementsInFramesFromSelection', 'normalizeLink', 'getElementAbsoluteCoords',
	'isBrowserStorageStateNewer', 'SYNC_BROWSER_TABS_TIMEOUT', 'getScrollToContentState',
	'hasBoundTextElement', 'getContainerCenter', 'isValidTextContainer', 'isOpaqueForBinding', 'getApproxMinLineWidth', 'getApproxMinLineHeight', 'DEFAULT_BOUND_TEXT_LABEL_POSITION',
	'getElementBounds', 'getContainerElement', 'fixBindingsAfterDeletion', 'getBoundTextMaxHeight', 'updateOriginalContainerCache', 'originalContainerCache',
	'computeContainerDimensionForBoundText', 'computeBoundTextPosition', 'getTextElementAngle', 'normalizeText', 'getBoundTextElementId', 'bumpVersion', 'getSelectedGroupIdForElement',
	'TEXT_TO_CENTER_SNAP_THRESHOLD', 'VERTICAL_ALIGN', 'DEFAULT_VERTICAL_ALIGN', 'TEXT_VIEWPORT_PADDING', 'TEXT_MAX_WRAP_WIDTH', 'TEXT_MAX_WRAP_WIDTH_ZOOMED_OUT',
	'pointRotateRads', 'scrollBoundsIntoView',
	'setLanguage', 'getLanguage', 'languages', 'defaultLang', 'enLangData', 'languageDetector', 'getShortcutFromShortcutName', 'languageKeys',
	'getFormFactor', 'loadDesktopUIModePreference', 'MQ_RIGHT_SIDEBAR_MIN_WIDTH',
	'getColorNameAndShadeFromColor', 'DEFAULT_ELEMENT_STROKE_COLOR_INDEX', 'DEFAULT_ELEMENT_BACKGROUND_COLOR_INDEX', 'updateElbowArrowRoute', 'canHaveArrowheads', 'getArrowheadForPicker',
	'actionToggleZenMode', 'actionToggleViewMode', 'actionToggleStats', 'actionFlipHorizontal', 'actionFlipVertical', 'actionSelectAll', 'actionCopyStyles', 'actionPasteStyles',
	'actionToggleElementLock', 'actionUnlockAllElements', 'actionTextAutoResize', 'actionToggleWrap', 'actionUnbindText', 'actionBindText', 'actionWrapTextInContainer', 'actionSelectAllElementsInFrame', 'actionRemoveAllElementsFromFrame', 'actionupdateFrameRendering', 'actionWrapSelectionInFrame', 'deburr', 'fuzzy', 'measureText', 'isElementCompletelyInViewport', 'FRAME_STYLE', 'lodashDebounce', 'isInteractive', 'AppStateObserver', 'MinimapController',
	'newStickyNoteElement', 'getStickyNoteLayout', 'getStickyNoteMinSize', 'DEFAULT_STICKY_NOTE_SIZE',
] as const;

// The engine is Excalidraw's own TypeScript, typed in the port; here its values pass through untyped.
export type Engine = Readonly<Record<(typeof ENGINE_NAMES)[number], any>>;
export type El = any;
export type AppState = Record<string, any>;

/** What App.tsx keeps for one pointer press (initialPointerDownState), as far as these tools read it. */
export interface Press {
	readonly origin: { x: number; y: number };
	readonly originInGrid: { x: number; y: number };
	readonly lastCoords: { x: number; y: number };
	readonly originalElements: Map<string, El>;
	readonly resize: { handleType: string | false; isResizing: boolean; offset: { x: number; y: number }; arrowDirection: string; center: { x: number; y: number } };
	readonly hit: { element: El | null; allHitElements: El[]; wasAddedToSelection: boolean; hasHitCommonBoundingBoxOfSelectedElements: boolean; arrowLabel?: boolean; hasBeenDuplicated?: boolean; advancedListMarkers?: readonly { elementId: string; contentStart: number; nextOriginalText: string }[] };
	readonly drag: { hasOccurred: boolean; offset: { x: number; y: number } | null; origin: { x: number; y: number }; blockDragging: boolean; lastOffset: { x: number; y: number } };
	readonly boxSelection: { hasOccurred: boolean };
	readonly withCmdOrCtrl: boolean;
}

/** A tool's answer to a press: what it does as the pointer moves and when it is released. */
export interface Session {
	/** The press was handled completely on pointer down (handleCanvasPointerDown returns): no move or release follows it. */
	readonly handled?: boolean;
	move?(event: PointerEvent, coords: { x: number; y: number }): void;
	up?(event: PointerEvent): void;
}

export interface Editor {
	/** App's id (nanoid() in its constructor): the token the library site's link carries back. */
	readonly id: string;
	readonly container: HTMLElement;
	readonly canvas: HTMLCanvasElement;
	readonly interactive: HTMLCanvasElement;
	readonly e: Engine;
	readonly scene: El;
	readonly renderer: El;
	readonly rc: El;
	/** The app as the engine's functions that take one read it (LinearElementEditor, renderInteractiveScene, EraserTrail). */
	readonly host: El;
	state: AppState;
	store?: El;
	history?: El;
	newCanvas?: HTMLCanvasElement;
	eraserTrail?: El;
	pendingErasure: Set<string>;
	frame?: number;
	lastPointerDown?: PointerEvent;
	lastPointerUp?: PointerEvent;
	/** The view mode the last update left (handleInteractionStateChange's prevState.viewModeEnabled). */
	viewMode?: boolean;
	/** App's lastPointerUpIsDoubleClick: this release came within TAP_TWICE_TIMEOUT of the last. */
	lastPointerUpIsDoubleClick?: boolean;
	lastPointerMove?: PointerEvent;
	/** The text being typed, with its overlay. */
	typing?: { readonly element: El; readonly input: HTMLTextAreaElement; submit(): void };
	/** A line or arrow being placed point by point (App.tsx's multiElement). */
	placing?: boolean;
	/** A hand-tool drag is under way (AppPan.isActive). */
	panning?: boolean;
	/** AppPan's spaceHeld: Space is down, so a main-button drag pans. */
	spaceHeld?: boolean;
	/** The pointers down on the canvas and the two-finger gesture they make. */
	readonly gesture: Gesture;
	/** The release of the press under way, run early when another press lands first (maybeCleanupAfterMissingPointerUp). */
	endSession?: (event: PointerEvent) => void;
	/** The props the interactive layer last rendered with (InteractiveCanvas's memo compares the next ones to them). */
	interactiveProps?: Readonly<Record<string, unknown>>;
	/** The state and scene nonce of the last update the app reported (componentDidUpdate's onChange). */
	updated?: { readonly state: AppState; readonly nonce: number | undefined };
	/** AppStateObserver.flush with the state of the update before. */
	flushState?: (previous: AppState) => void;
	/** The state before the updates this frame has not flushed yet. */
	unflushed?: AppState;
	/** Set by the editor once saving starts: LocalData.save of the current scene. */
	save?: () => void;
	/** The property actions the panel runs (actionProperties' performs), by name. */
	readonly properties: Readonly<Record<string, Action>>;
	/** Align, distribute, group and ungroup (their action files' performs), by name. */
	readonly arrange: Readonly<Record<string, Action>>;
	/** Set by the editor: deletes the selected elements (the Delete key and the panel's Delete button). */
	readonly deleteSelection: () => void;
	/** The declared page states (lib/site/states.json) the page now shows, by name. */
	readonly shown: Set<string>;
	/** The app's files (BinaryFiles), by id: what image elements show. */
	files: Record<string, import('./images.ts').FileData>;
	/** App's imageCache: each file's <img>, as the renderer reads it. */
	readonly imageCache: Map<string, { image: HTMLImageElement | Promise<HTMLImageElement>; mimeType: string }>;
	/** The variant each shown declaration with variants shows, by its name (none for the declaration's own steps). */
	readonly shownVariant: Map<string, string | undefined>;
	/** Set by the editor: draws the scene on the next frame. */
	readonly repaint: () => void;
	/** Set by the editor: applies the tool's cursor and toolbar look after a state change. */
	readonly toolChanged: () => void;
}

/**
 * Turns a declared page state (lib/site/states.json) on or off: the page holds it in Markless state and is told from inside its root.
 * A declaration with variants shows one at a time, the one `variant` names (none for the declaration's own steps).
 */
/**
 * `values` are the inline values convert found following the pointer (a menu's `left` and `top`): the event that turns the state on
 * carries them, so its first frame paints them; sent again with the state on, they move it.
 */
export function showDeclared(ed: Editor, name: string, on: boolean, variant?: string, values?: Readonly<Record<string, string | number>>): void {
	if (!values && ed.shown.has(name) === on && (!on || ed.shownVariant.get(name) === variant)) return;
	if (on) ed.shown.add(name);
	else ed.shown.delete(name);
	if (on) ed.shownVariant.set(name, variant);
	else ed.shownVariant.delete(name);
	ed.container.dispatchEvent(new CustomEvent('mmstate', { bubbles: true, detail: { name, on, ...(variant === undefined ? {} : { variant }), ...(values ? { values } : {}) } }));
	awaitRender(ed, name);
	// The @if arms Markless renders for the change hold their captured attributes until the editor writes its state into them again.
	requestAnimationFrame(() => ed.repaint());
}

// The declared states sent since Markless last rendered, by editor, and what waits for that render.
const rendering = new WeakMap<Editor, { readonly names: Set<string>; readonly waiting: (() => void)[] }>();

/** Markless renders a declared state's change when its markup is ready, which can be a task or a frame after the event: the first
 * insert or removal in the editor is that render. A change that renders nothing is taken as rendered after two frames. */
function awaitRender(ed: Editor, name: string): void {
	const pending = rendering.get(ed);
	if (pending) return void pending.names.add(name);
	const sent = { names: new Set([name]), waiting: [] as (() => void)[] };
	rendering.set(ed, sent);
	let done = false;
	const rendered = (): void => {
		if (done) return;
		done = true;
		observer.disconnect();
		rendering.delete(ed);
		for (const run of sent.waiting) run();
	};
	const observer = new MutationObserver(rendered);
	observer.observe(ed.container, { childList: true, subtree: true });
	requestAnimationFrame(() => requestAnimationFrame(rendered));
}

/** Runs now, or, when one of `names` was sent and Markless has not rendered it yet, as it renders it (before that frame paints): what the
 * editor writes beside an arm those states take away then changes in the same frame as the page. */
export function afterDeclared(ed: Editor, names: ReadonlySet<string>, run: () => void): void {
	const pending = rendering.get(ed);
	if (pending && [...pending.names].some((name) => names.has(name))) pending.waiting.push(run);
	else run();
}

/** Whether the element shows at this width: outside convert's viewport copies, or in the copy whose media query applies. */
export function isLive(el: Element): boolean {
	// A layer convert recorded at one viewport shows where its trigger does.
	const layer = el.closest<HTMLElement>('[data-mm-viewport][data-mm-layer]');
	const trigger = layer && el.ownerDocument.querySelector(`[data-mm-key="${CSS.escape(layer.dataset.mmLayer!)}"]`);
	if (trigger) return isLive(trigger);
	if (layer) return !layer.hidden;
	const media = el.closest<HTMLElement>('[data-mm-media]')?.dataset.mmMedia;
	return !media || matchMedia(media).matches;
}

/** The first element matching `selector` in the copy that shows at this width. */
export const liveOne = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T | null => [...root.querySelectorAll<T>(selector)].find(isLive) ?? null;

/** A class of the editor's root (App's render), also on the copies of it the page writes its layers inside (`data-mm-ancestor`). */
/**
 * A copy of the root mounted later (a layer served as a file, mounted at the end of the body on first open) takes the root's
 * classes as they are then: the theme and the form factor the page switched since it was written.
 */
export function mirrorRootOnCopies(ed: Editor): void {
	const doc = ed.container.ownerDocument;
	new MutationObserver((records) => {
		for (const r of records)
			for (const n of r.addedNodes)
				if (n instanceof Element) for (const copy of [n, ...n.querySelectorAll('[data-mm-ancestor].excalidraw')]) if (copy.matches('[data-mm-ancestor].excalidraw')) copy.className = ed.container.className;
	}).observe(doc.body, { childList: true });
}

export function rootClass(ed: Editor, name: string, on: boolean): void {
	ed.container.classList.toggle(name, on);
	for (const copy of ed.container.ownerDocument.querySelectorAll('[data-mm-ancestor].excalidraw')) copy.classList.toggle(name, on);
}

export const setState = (ed: Editor, next: AppState): void => {
	ed.state = { ...ed.state, ...next };
};

export const coords = (ed: Editor, event: { clientX: number; clientY: number }): { x: number; y: number } => ed.e.viewportCoordsToSceneCoords(event, ed.state);

export const isToolLocked = (ed: Editor): boolean => ed.state.activeTool.locked === true;

/** App.tsx's getEffectiveGridSize, as its pointer handlers pass it: none while Cmd or Ctrl is held. */
export const gridSize = (ed: Editor, event?: Pick<MouseEvent, 'metaKey' | 'ctrlKey'> | null): number | null =>
	ed.state.gridModeEnabled && !event?.[ed.e.KEYS.CTRL_OR_CMD as 'metaKey' | 'ctrlKey'] ? ed.state.gridSize : null;

/** App.tsx's getCurrentItemStrokeWidth. */
export const strokeWidth = (ed: Editor, type: string): number => ed.e.getStrokeWidthByKey(type, ed.state.currentItemStrokeWidthKey);

/** App.tsx's insertNewElement for an element outside any frame. */
export const insertNewElement = (ed: Editor, element: El): void => {
	ed.scene.insertElementsAtIndex([element], null);
};

/** App.tsx's getElementHitThreshold. */
export const hitThreshold = (ed: Editor, element: El): number => Math.max(element.strokeWidth / 2 + 0.1, 0.85 * (ed.e.DEFAULT_COLLISION_THRESHOLD / ed.state.zoom.value));

/** App.tsx's hitElement: a selected element is hit anywhere on its bounding box. */
export function hitElement(ed: Editor, x: number, y: number, element: El): boolean {
	const map = ed.scene.getNonDeletedElementsMap();
	if (ed.state.selectedElementIds[element.id] && ed.e.hasBoundingBox([element], ed.state, ed.host.editorInterface) && ed.e.hitElementBoundingBox(ed.e.pointFrom(x, y), element, map, hitThreshold(ed, element))) return true;
	return ed.e.hitElementItself({ point: ed.e.pointFrom(x, y), element, threshold: hitThreshold(ed, element), elementsMap: map, frameNameBound: frameNameBound(ed, element) });
}

/** App.tsx's getElementsAtPosition (locked elements and bound text only when asked for; an element its frame clips away there is no hit). */
export const elementsAt = (ed: Editor, x: number, y: number, includeBoundText = false, includeLocked = false): El[] =>
	ed.scene.getNonDeletedElements().filter((el: El) => (includeLocked || !el.locked) && (includeBoundText || !(ed.e.isTextElement(el) && el.containerId)) && hitElement(ed, x, y, el) && !clippedByFrameAt(ed, x, y, el));

/** App.isClippedByFrameAt: hitting a frame's element from outside the frame is no hit, while frames clip. */
function clippedByFrameAt(ed: Editor, x: number, y: number, element: El): boolean {
	const { e, state } = ed;
	const elementsMap = ed.scene.getNonDeletedElementsMap();
	const frame = e.getContainingFrame(element, elementsMap);
	return !!frame && state.frameRendering.enabled && state.frameRendering.clip && e.isFrameClippable(element, elementsMap) && !e.isCursorInFrame({ x, y }, frame, elementsMap);
}

/** App.tsx's getElementAtPosition. */
export function elementAt(ed: Editor, x: number, y: number, all: El[] = elementsAt(ed, x, y)): El | null {
	if (all.length > 1) {
		const top = all[all.length - 1];
		return ed.e.hitElementItself({ point: ed.e.pointFrom(x, y), element: top, threshold: hitThreshold(ed, top) / 2, elementsMap: ed.scene.getNonDeletedElementsMap(), frameNameBound: frameNameBound(ed, top) }) ? top : all[all.length - 2];
	}
	return all[0] ?? null;
}

/** Selects these elements only, with their groups (App.selection's getSelectionStateForElements, as a press selects). */
export function select(ed: Editor, elements: readonly El[]): void {
	setState(ed, ed.e.getSelectionStateForElements(elements, ed.scene.getNonDeletedElements(), ed.state));
}

/** App's frameNameBoundsCache: a frame's name, as its row shows on the page, in scene coordinates (null for other elements). */
export function frameNameBound(ed: Editor, element: El): { x: number; y: number; width: number; height: number; angle: number } | null {
	if (!ed.e.isFrameLikeElement(element)) return null;
	const div = document.getElementById(`excalidraw-frame-name-${element.id}`);
	if (!div) return null;
	const box = div.getBoundingClientRect();
	const topLeft = ed.e.viewportCoordsToSceneCoords({ clientX: box.x, clientY: box.y }, ed.state);
	const bottomRight = ed.e.viewportCoordsToSceneCoords({ clientX: box.right, clientY: box.bottom }, ed.state);
	return { x: topLeft.x, y: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y, angle: 0 };
}
