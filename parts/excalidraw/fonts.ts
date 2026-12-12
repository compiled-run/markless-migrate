// The editor's fonts as App holds them (the engine's AppFonts over Fonts and its registry), and actionChangeFontFamily's perform for the
// font picker's top picks, its list's choices and its hover previews (font-picker.ts). More fonts and font providers are not ported.
import { runAction, type Action } from './menus.ts';
import { getFormValue } from './properties.ts';
import type { AppState, Editor, El, Engine } from './state.ts';

/** FontPicker's DEFAULT_FONTS: each top pick's test id and the family it picks. */
const TOP_PICKS = (e: Engine): Readonly<Record<string, number>> => ({
	'font-family-hand-drawn': e.FONT_FAMILY.Excalifont,
	'font-family-normal': e.FONT_FAMILY.Nunito,
	'font-family-code': e.FONT_FAMILY['Comic Shanns'],
});
const PICK = '.top-picks-dnd__pick[data-testid]';

/**
 * App's constructor and componentDidMount for fonts: AppFonts, document font loads reported to it, and the scene's fonts loaded with the
 * current default family. This build's font files are its own (its bundler names them), so the asset path is this origin, as the
 * upstream app's own non-CDN build sets it.
 */
export function startFonts(ed: Editor): void {
	const { e, host } = ed;
	(window as Window & { EXCALIDRAW_ASSET_PATH?: string | string[] }).EXCALIDRAW_ASSET_PATH = window.origin;
	Object.assign(host, { ownerDocument: document, props: { ...host.props } });
	host.fonts = new e.AppFonts(host, { onBeforeSceneMutation: () => ed.store.scheduleAction(e.CaptureUpdateAction.NEVER) });
	host.fonts.onMount();
	document.fonts.addEventListener('loadingdone', (event) => {
		host.fonts.onDocumentFontsLoaded(event);
		ed.repaint();
	});
	host.fonts.refreshSceneFonts(ed.state.currentItemFontFamily);
}

// What a font preview changes, and so what taking it back restores (FONT_PREVIEW_*_KEYS).
const GEOMETRY_KEYS = ['x', 'y', 'width', 'height'] as const;
const CONTAINER_KEYS = [...GEOMETRY_KEYS, 'baseHeight'] as const;
const FONT_KEYS = ['fontFamily', 'lineHeight'] as const;
const TEXT_KEYS = [...FONT_KEYS, 'text', 'fontSize', 'baseFontSize', ...GEOMETRY_KEYS] as const;

/** getFontPreviewRevert: the cached values of the properties a preview changed, or null. */
function previewRevert(element: El, cached: El, keys: readonly string[]): Record<string, unknown> | null {
	const update: Record<string, unknown> = {};
	for (const key of keys) if (key in cached && element[key] !== cached[key]) update[key] = cached[key];
	return Object.keys(update).length ? update : null;
}

interface FontData {
	currentItemFontFamily?: number | null;
	currentHoveredFontFamily?: number | null;
	openPopup?: string | null;
	cachedElements?: Map<string, El>;
	resetAll?: boolean;
	resetContainers?: boolean;
}

/** actionChangeFontFamily's perform: a family chosen (the selected texts take it) or hovered (a preview, not recorded), or a preview taken back (resetAll). */
export function fontFamilyAction(e: Engine): Action {
	return {
		name: 'changeFontFamily',
		perform: (elements, appState, value, app) => {
			const { cachedElements, resetAll, resetContainers, ...nextAppState } = value as FontData;
			if (resetAll) {
				const resetAppState = { ...appState, ...nextAppState };
				if (appState.currentHoveredFontFamily == null) return { appState: resetAppState, captureUpdate: e.CaptureUpdateAction.NEVER };
				const containerIds = new Set<string>();
				for (const cached of cachedElements?.values() ?? []) if (e.isTextElement(cached) && cached.containerId) containerIds.add(cached.containerId);
				const nextElements = elements.map((element: El) => {
					const cached = cachedElements?.get(element.id);
					if (!cached || element.isDeleted || (!e.isTextElement(element) && !containerIds.has(element.id))) return element;
					if (e.isTextElement(element) && e.isTextElement(cached) && element.originalText !== cached.originalText) {
						const update = previewRevert(element, cached, FONT_KEYS);
						if (!update) return element;
						const next = e.newElementWith(element, update);
						e.redrawTextBoundingBox(next, app.scene.getContainerElement(element), app.scene, app.renderEnvironment);
						return next;
					}
					const update = previewRevert(element, cached, e.isTextElement(element) ? TEXT_KEYS : CONTAINER_KEYS);
					return update ? e.newElementWith(element, update) : element;
				});
				return { elements: nextElements, appState: resetAppState, captureUpdate: e.CaptureUpdateAction.NEVER };
			}
			e.invariant(value, 'actionChangeFontFamily: value must be defined');
			const { currentItemFontFamily, currentHoveredFontFamily } = value as FontData;
			let capture = e.CaptureUpdateAction.EVENTUALLY;
			let nextFontFamily: number | undefined;
			let skipOnHoverRender = false;
			if (currentItemFontFamily) {
				nextFontFamily = currentItemFontFamily;
				capture = e.CaptureUpdateAction.IMMEDIATELY;
			} else if (currentHoveredFontFamily) {
				nextFontFamily = currentHoveredFontFamily;
				const texts = e.getSelectedElements(elements, appState, { includeBoundTextElement: true }).filter((el: El) => e.isTextElement(el));
				if (texts.length > 200) skipOnHoverRender = true;
				else {
					let i = 0;
					let length = 0;
					while (i < texts.length && length < 5000) length += texts[i++]?.originalText.length || 0;
					if (length > 5000) skipOnHoverRender = true;
				}
			}
			const result: { elements?: El[]; appState: AppState; captureUpdate: string } = { appState: { ...appState, ...nextAppState }, captureUpdate: capture };
			if (!nextFontFamily || skipOnHoverRender) return result;
			const family = nextFontFamily;
			const mapping = new Map<El, El | null>();
			let uniqueChars = new Set<string>();
			const skipFontFaceCheck = !!currentHoveredFontFamily && app.fonts.instance.isFamilyLoaded(family);
			const hasFontMetrics = e.isFontMetadataAvailable(family);
			const selected = e.arrayToMap(e.getSelectedElements(elements, appState, { includeBoundTextElement: true }));
			result.elements = elements.map((oldElement: El) => {
				if (!selected.get(oldElement.id) && oldElement.id !== appState.editingTextElement?.id) return oldElement;
				if (!e.isTextElement(oldElement) || (oldElement.fontFamily === family && !currentItemFontFamily)) return oldElement;
				const newElement = e.newElementWith(oldElement, { fontFamily: family, ...(hasFontMetrics ? { lineHeight: e.getLineHeight(family) } : null) });
				const cachedContainer = cachedElements?.get(oldElement.containerId || '');
				const container = app.scene.getContainerElement(oldElement);
				if (resetContainers && container && cachedContainer) {
					const update = previewRevert(container, cachedContainer, CONTAINER_KEYS);
					if (update) app.scene.mutateElement(container, update);
				}
				if (!skipFontFaceCheck) uniqueChars = new Set([...uniqueChars, ...Array.from(newElement.originalText as string)]);
				mapping.set(newElement, container);
				return e.isStickyNoteElement(newElement) ? e.normalizeStickyNote(newElement) : newElement;
			});
			if (!hasFontMetrics) app.fonts.repairTextOnFontLoad(Array.from(mapping.keys()));
			const fontString = `10px ${e.getFontFamilyString({ fontFamily: family })}`;
			const chars = Array.from(uniqueChars.values()).join() || ' ';
			if (!currentHoveredFontFamily) app.fonts.instance.retryFailedFontFaces(family);
			const isLoaded = skipFontFaceCheck || document.fonts.check(fontString, chars);
			const loadedFacesBefore = isLoaded && !skipFontFaceCheck ? new Set(Array.from(document.fonts).filter((face) => face.status === 'loaded')) : null;
			if (isLoaded) for (const [element, container] of mapping) e.redrawTextBoundingBox(element, container, app.scene, app.renderEnvironment);
			if (!skipFontFaceCheck)
				document.fonts
					.load(fontString, chars)
					.then((fontFaces) => {
						if (loadedFacesBefore && fontFaces.every((face) => loadedFacesBefore.has(face))) return;
						if (mapping.size) {
							const redraw = () => {
								for (const [element, container] of mapping) {
									const latest = app.scene.getElement(element.id);
									const latestContainer = container ? app.scene.getElement(container.id) : null;
									if (latest && e.isTextElement(latest) && latest.fontFamily === family) e.redrawTextBoundingBox(latest, latestContainer, app.scene, app.renderEnvironment);
								}
							};
							if (app.state.currentHoveredFontFamily != null) redraw();
							else app.fonts.instance.runSceneRepair(redraw);
						}
						app.fonts.instance.onLoaded(fontFaces);
					})
					.catch((error: unknown) => console.error(`Failed to load font "${fontString}"`, error));
			return result;
		},
	};
}

/** A press on one of the picker's top picks (FontPicker's selectPick). */
export function fontPickClick(ed: Editor, target: Element): boolean {
	const pick = target.closest(PICK);
	const family = pick && TOP_PICKS(ed.e)[pick.getAttribute('data-testid')!];
	if (family === undefined || family === null) return false;
	runAction(ed, fontFamilyAction(ed.e), { openPopup: null, currentHoveredFontFamily: null, currentItemFontFamily: family });
	return true;
}

/** The top pick of the family the panel shows marked active: the PanelComponent's selectedFontFamily with the popup closed. */
export function showFontPicks(ed: Editor): void {
	const { e } = ed;
	const elementsMap = ed.scene.getNonDeletedElementsMap();
	const current = getFormValue(ed, (el) => (e.isTextElement(el) ? el.fontFamily : (e.getBoundTextElement(el, elementsMap)?.fontFamily ?? null)), (el) => e.isTextElement(el) || e.getBoundTextElement(el, elementsMap) !== null, (hasSelection) => (hasSelection ? null : ed.state.currentItemFontFamily || e.DEFAULT_FONT_FAMILY));
	const picks = TOP_PICKS(e);
	// The canvas background's and the colour pickers' top picks share the class: only the families' are this panel's.
	for (const pick of ed.container.querySelectorAll(PICK)) {
		const id = pick.getAttribute('data-testid')!;
		if (id in picks) pick.classList.toggle('active', picks[id] === current);
	}
}
