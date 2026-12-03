// The editor's fonts as App holds them (the engine's AppFonts over Fonts and its registry), and actionChangeFontFamily's perform for the
// font picker's top picks. Hover previews and the full font list (search, more fonts, providers) are not ported.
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

/** actionChangeFontFamily's perform for a family chosen (not hovered): the selected texts take it, laid out again once its faces load. */
export function fontFamilyAction(e: Engine): Action {
	return {
		name: 'changeFontFamily',
		perform: (elements, appState, value, app) => {
			const { currentItemFontFamily: nextFontFamily, ...nextAppState } = value as { currentItemFontFamily: number } & AppState;
			e.invariant(value, 'actionChangeFontFamily: value must be defined');
			const result: { elements?: El[]; appState: AppState; captureUpdate: string } = { appState: { ...appState, ...nextAppState, currentItemFontFamily: nextFontFamily }, captureUpdate: e.CaptureUpdateAction.IMMEDIATELY };
			const mapping = new Map<El, El | null>();
			let uniqueChars = new Set<string>();
			const hasFontMetrics = e.isFontMetadataAvailable(nextFontFamily);
			const selected = e.arrayToMap(e.getSelectedElements(elements, appState, { includeBoundTextElement: true }));
			result.elements = elements.map((oldElement: El) => {
				if (!selected.get(oldElement.id) && oldElement.id !== appState.editingTextElement?.id) return oldElement;
				if (!e.isTextElement(oldElement)) return oldElement;
				const newElement = e.newElementWith(oldElement, { fontFamily: nextFontFamily, ...(hasFontMetrics ? { lineHeight: e.getLineHeight(nextFontFamily) } : null) });
				uniqueChars = new Set([...uniqueChars, ...Array.from(newElement.originalText as string)]);
				mapping.set(newElement, app.scene.getContainerElement(oldElement));
				return e.isStickyNoteElement(newElement) ? e.normalizeStickyNote(newElement) : newElement;
			});
			if (!hasFontMetrics) app.fonts.repairTextOnFontLoad(Array.from(mapping.keys()));
			const fontString = `10px ${e.getFontFamilyString({ fontFamily: nextFontFamily })}`;
			const chars = Array.from(uniqueChars.values()).join() || ' ';
			app.fonts.instance.retryFailedFontFaces(nextFontFamily);
			const isLoaded = document.fonts.check(fontString, chars);
			const loadedFacesBefore = isLoaded ? new Set(Array.from(document.fonts).filter((face) => face.status === 'loaded')) : null;
			if (isLoaded) for (const [element, container] of mapping) e.redrawTextBoundingBox(element, container, app.scene, app.renderEnvironment);
			document.fonts
				.load(fontString, chars)
				.then((fontFaces) => {
					if (loadedFacesBefore && fontFaces.every((face) => loadedFacesBefore.has(face))) return;
					if (mapping.size)
						app.fonts.instance.runSceneRepair(() => {
							for (const [element, container] of mapping) {
								const latest = app.scene.getElement(element.id);
								const latestContainer = container ? app.scene.getElement(container.id) : null;
								if (latest && e.isTextElement(latest) && latest.fontFamily === nextFontFamily) e.redrawTextBoundingBox(latest, latestContainer, app.scene, app.renderEnvironment);
							}
						});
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
	for (const pick of ed.container.querySelectorAll(PICK)) pick.classList.toggle('active', picks[pick.getAttribute('data-testid')!] === current);
}
