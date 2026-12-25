// Copy, cut and paste of elements: App.clipboard's onCopy, onCut and pasteFromClipboard, actionCopy's perform, and App's
// addElementsFromPasteOrLibrary with AppDuplicate's duplicateAtSceneCoords (no frames, files or host callbacks here).
// clipboard.ts reaches PNG metadata code the browser build rejects, so its functions for elements are copied out of it.
import { addMissingFiles, addNewImagesToImageCache, insertImages, type FileData } from './images.ts';
import { syncActionResult, type ActionResult } from './menus.ts';
import { setActiveTool } from './toolbar.ts';
import { setState, strokeWidth, type Editor, type El } from './state.ts';
import { appText } from './text.ts';

const isActive = (ed: Editor) => ed.container.contains(document.activeElement);

/** clipboard.ts's serializeAsClipboardJSON: the elements (a child of a frame not copied leaves it) and their image files. */
function serializeAsClipboardJSON(ed: Editor, elements: readonly El[], files: Record<string, unknown> | null): string {
	const { e } = ed;
	const elementsMap = e.arrayToMap(elements);
	const framesToCopy = new Set(elements.filter((element) => e.isFrameLikeElement(element)));
	let foundFile = false;
	const _files = elements.reduce((acc: Record<string, unknown>, element) => {
		if (e.isInitializedImageElement(element)) {
			foundFile = true;
			if (files && files[element.fileId]) acc[element.fileId] = files[element.fileId];
		}
		return acc;
	}, {});
	if (foundFile && !files) console.warn('copyToClipboard: attempting to file element(s) without providing associated `files` object.');
	return JSON.stringify({
		type: e.EXPORT_DATA_TYPES.excalidrawClipboard,
		elements: elements.map((element) => {
			if (e.getContainingFrame(element, elementsMap) && !framesToCopy.has(e.getContainingFrame(element, elementsMap))) {
				const copiedElement = e.deepCopyElement(element);
				e.mutateElement(copiedElement, elementsMap, { frameId: null });
				return copiedElement;
			}
			return element;
		}),
		files: files ? _files : undefined,
	});
}

/** clipboard.ts's copyTextToSystemClipboard: on the copy event's data, else navigator.clipboard.writeText (no execCommand textarea here). */
async function copyTextToSystemClipboard(ed: Editor, text: Record<string, string>, clipboardEvent: ClipboardEvent | null): Promise<void> {
	const entries = Object.entries(text);
	try {
		if (clipboardEvent) {
			for (const [mimeType, value] of entries) {
				clipboardEvent.clipboardData?.setData(mimeType, value);
				if (clipboardEvent.clipboardData?.getData(mimeType) !== value) throw new Error('Failed to setData on clipboardEvent');
			}
			return;
		}
	} catch (error) {
		console.error(error);
	}
	const plainTextEntry = entries.find(([mimeType]) => mimeType === ed.e.MIME_TYPES.text);
	if (plainTextEntry) await navigator.clipboard.writeText(plainTextEntry[1]);
}

/** actionCopy's perform: the selection, its bound text and frame children, on the clipboard as Excalidraw's JSON (copyToClipboard). */
async function copy(ed: Editor, event: ClipboardEvent | null): Promise<ActionResult> {
	const { MIME_TYPES } = ed.e;
	const elementsToCopy = ed.scene.getSelectedElements({ selectedElementIds: ed.state.selectedElementIds, includeBoundTextElement: true, includeElementsInFrames: true });
	const captureUpdate = ed.e.CaptureUpdateAction.EVENTUALLY;
	try {
		const json = serializeAsClipboardJSON(ed, elementsToCopy, ed.files);
		await copyTextToSystemClipboard(ed, { [MIME_TYPES.excalidrawClipboard]: json, [MIME_TYPES.text]: json }, event);
	} catch (error) {
		return { captureUpdate, appState: { ...ed.state, errorMessage: (error as Error).message } };
	}
	return { captureUpdate };
}

/** parseClipboard for a paste event's text (HTML mixed content is not ported): its elements when it holds Excalidraw's JSON, else its text. */
function parseClipboard(ed: Editor, event: ClipboardEvent, isPlainPaste: boolean): { elements?: El[]; files?: Record<string, FileData>; programmaticAPI?: boolean; text?: string } {
	const { EXPORT_DATA_TYPES, MIME_TYPES } = ed.e;
	const value = (event.clipboardData?.getData(MIME_TYPES.text) || '').trim();
	try {
		const data = JSON.parse(value);
		const programmaticAPI = data.type === EXPORT_DATA_TYPES.excalidrawClipboardWithAPI;
		if ([EXPORT_DATA_TYPES.excalidraw, EXPORT_DATA_TYPES.excalidrawClipboard, EXPORT_DATA_TYPES.excalidrawClipboardWithAPI].includes(data?.type) && Array.isArray(data.elements)) {
			return { elements: data.elements, files: data.files, text: isPlainPaste ? JSON.stringify(data.elements, null, 2) : undefined, programmaticAPI };
		}
	} catch {}
	return { text: value };
}

/** duplicateAtSceneCoords, then the rest of addElementsFromPasteOrLibrary: the copies centred on the point, selected, the selection tool chosen. */
function addElements(ed: Editor, pasted: readonly El[], retainSeed: boolean): void {
	const { e } = ed;
	const elements = e.restoreElements(pasted, null, { deleteInvisibleElements: true });
	const { x, y } = e.viewportCoordsToSceneCoords({ clientX: ed.host.viewport.lastPosition.x, clientY: ed.host.viewport.lastPosition.y }, ed.state);
	const [minX, minY, maxX, maxY] = e.getCommonBounds(elements);
	const [gridX, gridY] = e.getGridPoint(x - Math.abs(maxX - minX) / 2, y - Math.abs(maxY - minY) / 2, ed.host.getEffectiveGridSize());
	const { duplicatedElements } = e.duplicateElements({
		type: 'everything',
		elements: elements.map((element: El) => e.newElementWith(element, { x: element.x + gridX - minX, y: element.y + gridY - minY })),
		randomizeSeed: !retainSeed,
		preserveFrameChildrenOrder: true,
	});
	const nextElements = [...ed.scene.getElementsIncludingDeleted(), ...duplicatedElements];
	e.syncMovedIndices(nextElements, e.arrayToMap(duplicatedElements));
	ed.scene.replaceAllElements(nextElements);
	ed.store.scheduleCapture();
	setState(ed, { openSidebar: null, ...e.getSelectionStateForElements(e.excludeElementsInFramesFromSelection(duplicatedElements), ed.scene.getNonDeletedElements(), ed.state) });
}

let plainPaste = false;
let plainPasteTimer = 0;

/** onPasteShortcut: whether the paste that follows Cmd/Ctrl+V is a plain one (with Shift). */
export function pasteShortcut(event: KeyboardEvent): void {
	plainPaste = event.shiftKey;
	clearTimeout(plainPasteTimer);
	plainPasteTimer = window.setTimeout(() => (plainPaste = false), 100);
}

/** pasteFromClipboard for what this editor inserts: images, Excalidraw elements and text (embeds and charts are not ported). */
async function paste(ed: Editor, event: ClipboardEvent): Promise<void> {
	const { e } = ed;
	const isPlainPaste = plainPaste;
	if (!isActive(ed)) return;
	const under = document.elementFromPoint(ed.host.viewport.lastPosition.x, ed.host.viewport.lastPosition.y);
	if (!(under instanceof HTMLCanvasElement) || e.isWritableElement(document.activeElement)) return;
	const data = parseClipboard(ed, event, isPlainPaste);
	// Image files (or SVG code) are inserted at the pointer.
	const images = [...(event.clipboardData?.files ?? [])].filter((file) => e.isSupportedImageFile(file));
	const svg = data.text?.trim();
	if (!images.length && svg && !isPlainPaste && svg.startsWith('<svg') && svg.endsWith('</svg>')) images.push(e.SVGStringToFile(svg));
	if (images.length) {
		event.preventDefault();
		const { x, y } = e.viewportCoordsToSceneCoords({ clientX: ed.host.viewport.lastPosition.x, clientY: ed.host.viewport.lastPosition.y }, ed.state);
		await insertImages(ed, images, x, y);
		return;
	}
	// The pasted elements' image files join the app's.
	if (data.files) {
		addMissingFiles(ed, data.files);
		void addNewImagesToImageCache(ed);
	}
	if (data.elements && !data.programmaticAPI) addElements(ed, data.elements, isPlainPaste);
	else if (data.text) addTextFromPaste(ed, data.text);
	setActiveTool(ed, ed.state.preferredSelectionTool.type);
	event.preventDefault();
}

/** actionCopy from a menu: no copy event, so the copy goes through navigator.clipboard. */
export function copySelection(ed: Editor): void {
	void copy(ed, null).then((result) => syncActionResult(ed, result));
}

/** actionPaste: the system clipboard read (a refusal is left silent, as the action leaves it), then pasteFromClipboard with its text. */
export async function pasteFromSystem(ed: Editor): Promise<void> {
	let text: string;
	try {
		text = await navigator.clipboard.readText();
	} catch (error) {
		if ((error as Error).name === 'AbortError' || (error as Error).name === 'NotAllowedError') return;
		syncActionResult(ed, { captureUpdate: ed.e.CaptureUpdateAction.EVENTUALLY, appState: { ...ed.state, errorMessage: ed.e.t('errors.asyncPasteFailedOnRead') } });
		return;
	}
	const clipboardData = new DataTransfer();
	clipboardData.setData(ed.e.MIME_TYPES.text, text);
	await paste(ed, new ClipboardEvent('paste', { clipboardData }));
}

/** actionCut: the copy, then actionDeleteSelected. Its keyTest runs it on Cmd/Ctrl+X with no copy event, so the copy goes through navigator.clipboard. */
export function cut(ed: Editor, event: ClipboardEvent | null): void {
	void copy(ed, event);
	ed.deleteSelection();
}
export const cutForKey = (ed: Editor, event: KeyboardEvent): boolean => event[ed.e.KEYS.CTRL_OR_CMD as 'metaKey'] && event.key === ed.e.KEYS.X;

/** The document's copy, cut and paste events, as App.tsx listens for them. */
export function startClipboard(ed: Editor): void {
	document.addEventListener('copy', (event) => {
		if (!isActive(ed) || ed.e.isWritableElement(event.target)) return;
		// executeAction(actionCopy): its perform is async, and the updater syncs what it resolves to.
		void copy(ed, event).then((result) => syncActionResult(ed, result));
		event.preventDefault();
		event.stopPropagation();
	});
	document.addEventListener('cut', (event) => {
		if (!isActive(ed) || ed.e.isWritableElement(event.target)) return;
		cut(ed, event);
		event.preventDefault();
		event.stopPropagation();
	});
	document.addEventListener('paste', (event) => void paste(ed, event));
}

/**
 * AppClipboard.addTextFromPaste, as one text element centred at the pointer: wrapped as a typed text wraps when wider than it may grow,
 * then moved into view when it wraps; selected and captured. (Splitting into lines, its toast, embeds and frames are not ported.)
 */
function addTextFromPaste(ed: Editor, text: string): void {
	const { e, state } = ed;
	const { x, y } = e.viewportCoordsToSceneCoords({ clientX: ed.host.viewport.lastPosition.x, clientY: ed.host.viewport.lastPosition.y }, state);
	const props = {
		x, y, strokeColor: state.currentItemStrokeColor, backgroundColor: state.currentItemBackgroundColor, fillStyle: state.currentItemFillStyle, strokeWidth: strokeWidth(ed, 'text'),
		strokeStyle: state.currentItemStrokeStyle, roundness: null, roughness: state.currentItemRoughness, opacity: state.currentItemOpacity, text, fontSize: state.currentItemFontSize,
		fontFamily: state.currentItemFontFamily, textAlign: state.currentItemTextAlign, verticalAlign: e.DEFAULT_VERTICAL_ALIGN, locked: false,
	};
	const fontString = e.getFontString({ fontSize: props.fontSize, fontFamily: props.fontFamily });
	const lineHeight = e.getLineHeight(props.fontFamily);
	const originalText = e.normalizeText(text).trim();
	if (!originalText.length) return;
	const text_ = appText(ed);
	const offsets = text_.getTextViewportOffsets();
	const maxTextWidth = text_.getMaxTextWidth(offsets);
	const renderEnvironment = ed.host.renderEnvironment;
	const wraps = e.measureText(originalText, fontString, lineHeight, renderEnvironment).width > maxTextWidth;
	const wrappedText = wraps ? e.wrapText(originalText, fontString, maxTextWidth, renderEnvironment) : originalText;
	const metrics = e.measureText(wrappedText, fontString, lineHeight, renderEnvironment);
	const { x: anchorRatio } = e.getTextAnchorRatios(props);
	let element = e.newTextElement({ ...props, x: x + metrics.width * (anchorRatio - 0.5), y: y - metrics.height / 2, text: wrappedText, originalText, lineHeight, autoResize: !wraps, frameId: null, renderEnvironment });
	const scroll = !element.autoResize ? e.scrollBoundsIntoView({ bounds: e.getCommonBounds([element]), appState: state, offsets }) : null;
	if (scroll) element = e.newElementWith(element, { x: element.x + scroll.scrollX - state.scrollX, y: element.y + scroll.scrollY - state.scrollY });
	ed.scene.insertElementsAtIndex([element], null);
	ed.host.fonts?.repairTextOnFontLoad?.([element]);
	ed.store.scheduleCapture();
	setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({ [element.id]: true }, ed.state) });
	ed.repaint();
}
