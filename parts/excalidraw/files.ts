// Files in and out, through the original's own data modules: ImageExportDialog's settings, preview and buttons (App.onExportImage's
// exportCanvas), actionSaveFileToDisk (saveAsJSON) from the Save to dialog, and actionLoadScene (loadFromJSON) from the menu's Open.
import { insertImages } from './images.ts';
import { runAction, syncActionResult } from './menus.ts';
import { setState, type Editor, type El } from './state.ts';

const MODAL = '.ImageExportModal';
const PREVIEW = '.ImageExportModal__preview__canvas canvas';
const BUTTONS = '.ImageExportModal__settings__buttons__button';
const FILENAME = '.ImageExportModal__preview__filename input.TextInput';
const SCALES = [1, 2, 3];

/** ImageExportModal's local state, from the app state as the dialog opened (useState's initial values). */
interface Modal {
	selectionOnly: boolean;
	background: boolean;
	embed: boolean;
	scale: number;
	request: number;
	/** ImageExportDialog's snapshots, taken as it opens (cloneJSON): what the preview and the export show, whatever changes meanwhile. */
	readonly elements: readonly El[];
	readonly appState: Record<string, unknown>;
}
const modals = new WeakMap<Editor, Modal>();

/** The export actions' perform (actionChangeExportBackground and the like): one app state key set, captured eventually. */
const appStateAction = (ed: Editor, name: string, key: string) => ({ name, perform: (_: readonly El[], appState: Record<string, unknown>, value: unknown) => ({ appState: { ...appState, [key]: value }, captureUpdate: ed.e.CaptureUpdateAction.EVENTUALLY }) });

/** The app's getName: the scene's name, or Untitled with the date. */
const nameOf = (ed: Editor): string => ed.state.name || `${ed.e.t('labels.untitled')}-${ed.e.getDateTime()}`;

function exported(ed: Editor, modal: Modal): { exportedElements: readonly El[]; exportingFrame: El | null } {
	return ed.e.prepareElementsForExport(modal.elements, modal.appState, modal.selectionOnly);
}

/** The preview effect: the scene exported at scale 1 to fit the preview box, drawn on the preview's canvas. */
async function renderPreview(ed: Editor, modal: Modal): Promise<void> {
	const { e } = ed;
	const canvas = document.querySelector<HTMLCanvasElement>(PREVIEW);
	const box = canvas?.parentElement;
	if (!canvas || !box?.offsetWidth) return;
	const request = ++modal.request;
	const { exportedElements, exportingFrame } = exported(ed, modal);
	const config = { ...e.getExportConfigFromAppState({ ...modal.appState, exportBackground: modal.background, exportWithDarkMode: ed.state.exportWithDarkMode, exportScale: 1 }), padding: e.DEFAULT_EXPORT_PADDING, maxWidthOrHeight: Math.max(box.offsetWidth, box.offsetHeight), exportingFrame, fontResolvers: ed.host.fonts?.instance.fontResolvers };
	const rendered: HTMLCanvasElement = await e.exportScene({ type: 'canvas', data: { elements: exportedElements, appState: modal.appState, files: ed.files }, config });
	if (request !== modal.request) return;
	// The dialog's own canvas takes the exported one's pixels (the page keeps its nodes).
	canvas.width = rendered.width;
	canvas.height = rendered.height;
	canvas.getContext('2d')?.drawImage(rendered, 0, 0);
}

/** Whenever the editor updates: the modal's state starts as the dialog opens and goes as it closes; the preview follows. */
export function showExport(ed: Editor): void {
	const open = ed.state.openDialog?.name === 'imageExport';
	if (!open) {
		modals.delete(ed);
		return;
	}
	let modal = modals.get(ed);
	if (!modal) {
		const { state } = ed;
		const elements = ed.scene.getNonDeletedElements();
		modal = { selectionOnly: ed.e.isSomeElementSelected(elements, state), background: state.exportBackground, embed: state.exportEmbedScene, scale: state.exportScale, request: 0, elements: ed.e.cloneJSON(elements), appState: ed.e.cloneJSON(state) };
		modals.set(ed, modal);
		// The settings show the modal's state as it starts.
		const set = (id: string, on: boolean) => {
			const input = document.querySelector<HTMLInputElement>(`${MODAL} #${id}`);
			if (input) input.checked = on;
		};
		set('exportBackgroundSwitch', modal.background);
		set('exportDarkModeSwitch', state.exportWithDarkMode);
		set('exportEmbedSwitch', modal.embed);
		set('exportOnlySelected', modal.selectionOnly);
		document.querySelectorAll<HTMLInputElement>(`${MODAL} input[name="exportScale"]`).forEach((radio, i) => (radio.checked = SCALES[i] === modal!.scale));
		// The file name field a browser without the File System Access API gets (useState(name)).
		const filename = document.querySelector<HTMLInputElement>(FILENAME);
		if (filename) filename.value = nameOf(ed);
	}
	drawPreviewWhenShown(ed, modal);
}

// The modals whose preview waits for the page to insert the dialog.
const awaitingBox = new WeakSet<Modal>();

/** The preview effect runs once the dialog has mounted. The page inserts the declared dialog when its markup is ready, which can be a
 * task or frames after the event (after the editor's next frame): with the box on the page the next frame draws the preview, and
 * before it, the preview is drawn as the box is inserted (an empty scene gets no other update to draw it). */
function drawPreviewWhenShown(ed: Editor, modal: Modal): void {
	const shown = (): boolean => !!document.querySelector<HTMLCanvasElement>(PREVIEW)?.parentElement?.offsetWidth;
	if (shown()) return void requestAnimationFrame(() => void renderPreview(ed, modal));
	if (awaitingBox.has(modal)) return;
	awaitingBox.add(modal);
	const observer = new MutationObserver(() => {
		if (modals.get(ed) !== modal) return observer.disconnect();
		if (!shown()) return;
		observer.disconnect();
		awaitingBox.delete(modal);
		void renderPreview(ed, modal);
	});
	observer.observe(document.body, { childList: true, subtree: true });
}

/** The settings' onChange: each switch, the scale and the selection-only switch, as ImageExportModal sets its state and runs its action. */
export function exportInput(ed: Editor, target: Element): boolean {
	const modal = modals.get(ed);
	if (!modal || !(target instanceof HTMLInputElement) || !target.closest(MODAL)) return false;
	// The file name field's onChange: actionChangeProjectName.
	if (target.matches(FILENAME)) runAction(ed, appStateAction(ed, 'changeProjectName', 'name'), target.value);
	else if (target.id === 'exportBackgroundSwitch') {
		modal.background = target.checked;
		runAction(ed, appStateAction(ed, 'changeExportBackground', 'exportBackground'), target.checked);
	} else if (target.id === 'exportDarkModeSwitch') {
		// actionExportWithDarkMode: the choice outlasts the dialog for this session, over the theme.
		ed.host.sessionExportThemeOverride = target.checked ? ed.e.THEME.DARK : ed.e.THEME.LIGHT;
		runAction(ed, appStateAction(ed, 'exportWithDarkMode', 'exportWithDarkMode'), target.checked);
	}
	else if (target.id === 'exportEmbedSwitch') {
		modal.embed = target.checked;
		runAction(ed, appStateAction(ed, 'changeExportEmbedScene', 'exportEmbedScene'), target.checked);
	} else if (target.id === 'exportOnlySelected') {
		modal.selectionOnly = target.checked;
		void renderPreview(ed, modal);
	} else if (target.name === 'exportScale') {
		const scale = SCALES[[...document.querySelectorAll(`${MODAL} input[name="exportScale"]`)].indexOf(target)];
		if (scale === undefined) return false;
		modal.scale = scale;
		runAction(ed, appStateAction(ed, 'changeExportScale', 'exportScale'), scale);
	} else return false;
	return true;
}

/** App.onExportImage for the PNG, SVG and clipboard buttons, through exportCanvas. */
export function exportClick(ed: Editor, target: Element): boolean {
	const modal = modals.get(ed);
	const button = target.closest(BUTTONS);
	if (!modal || !button) return false;
	const type = (['png', 'svg', 'clipboard'] as const)[[...document.querySelectorAll(BUTTONS)].indexOf(button)];
	if (!type) return false;
	const { exportedElements, exportingFrame } = exported(ed, modal);
	void ed.e
		.exportCanvas(type, exportedElements, ed.state, ed.files, { name: nameOf(ed), exportingFrame, fontResolvers: ed.host.fonts?.instance.fontResolvers, renderEnvironment: ed.host.renderEnvironment })
		.then((fileHandle: unknown) => {
			if (ed.state.exportEmbedScene && fileHandle && ed.e.isImageFileHandle(fileHandle)) setState(ed, { fileHandle });
		})
		.catch((error: Error) => {
			if (error?.name === 'AbortError') return;
			console.error(error);
			setState(ed, { errorMessage: error.message });
			ed.repaint();
		});
	return true;
}

/** actionSaveFileToDisk (a new file: the dialog closed) and actionSaveToActiveFile (the file the scene came from or was saved to, if any). */
export function saveToDisk(ed: Editor, toActiveFile = false): void {
	const { e } = ed;
	const elements = ed.scene.getElementsIncludingDeleted();
	const previous = toActiveFile ? ed.state.fileHandle : null;
	void e
		.saveAsJSON({ data: { elements, appState: ed.state, files: ed.files }, filename: nameOf(ed), fileHandle: previous })
		.then(({ fileHandle }: { fileHandle: { name?: string } | null }) => {
			const message = previous && fileHandle?.name ? e.t('toast.fileSavedToFilename').replace('{filename}', `"${fileHandle.name}"`) : e.t('toast.fileSaved');
			setState(ed, { ...(toActiveFile ? {} : { openDialog: null }), fileHandle, toast: { message, duration: toActiveFile ? 1500 : 3000 } });
			ed.repaint();
		})
		.catch((error: Error) => {
			if (error?.name !== 'AbortError') console.error(error);
			setState(ed, { toast: null });
			ed.repaint();
		});
}

/** actionLoadScene: the chosen file's scene and app state replace the editor's, as one undo step; `loaded` runs with it. */
export function loadScene(ed: Editor, loaded?: () => void): void {
	const { e } = ed;
	void e
		.loadFromJSON(ed.state, ed.scene.getElementsIncludingDeleted())
		.then(({ elements, appState }: { elements: readonly El[]; appState: Record<string, unknown> }) => {
			runAction(ed, { name: 'loadScene', perform: () => ({ elements, appState, captureUpdate: e.CaptureUpdateAction.IMMEDIATELY }) });
			loaded?.();
			ed.host?.fonts?.loadSceneFonts?.().then(() => ed.repaint());
		})
		.catch((error: Error) => {
			if (error?.name === 'AbortError') return;
			setState(ed, { errorMessage: error.message });
			ed.repaint();
		});
}

/** The keys of actionSaveToActiveFile (Cmd/Ctrl+S), actionSaveFileToDisk (Cmd/Ctrl+Shift+S) and actionLoadScene (Cmd/Ctrl+O). */
export function fileKey(ed: Editor, event: KeyboardEvent): boolean {
	const { KEYS } = ed.e;
	if (!event[KEYS.CTRL_OR_CMD as 'metaKey'] || ed.state.viewModeEnabled) return false;
	if (event.key === KEYS.S && !event.shiftKey) saveToDisk(ed, true);
	else if (event.key.toLowerCase() === KEYS.S && event.shiftKey) saveToDisk(ed);
	else if (event.key === KEYS.O) loadScene(ed);
	else return false;
	return true;
}

/**
 * handleAppOnDrop for one dropped file (loadFileToCanvas): a saved scene replaces the editor's as one undo step, the elements it had kept
 * out of the step; the toast says how to undo it. (A library file and Shift's insert at the pointer are not ported.)
 */
export async function dropFile(ed: Editor, event: DragEvent): Promise<void> {
	const { e } = ed;
	const files = [...(event.dataTransfer?.files ?? [])];
	if (!files.length) return;
	event.preventDefault();
	// Image files are inserted where they were dropped (a PNG or SVG holding a scene loads it instead).
	const insertDropped = async () => {
		const images = files.filter((file) => e.isSupportedImageFile(file));
		if (!images.length) return false;
		const { x, y } = e.viewportCoordsToSceneCoords(event, ed.state);
		await insertImages(ed, images, x, y);
		return true;
	};
	try {
		const file = await e.normalizeFile(files[0]!);
		const elements = ed.scene.getElementsIncludingDeleted();
		// A PNG or SVG may hold a scene; another image is inserted; any other file is tried as a scene.
		const sceneImage = file.type === e.MIME_TYPES.png || file.type === e.MIME_TYPES.svg;
		if (files.length !== 1 || (!sceneImage && e.isSupportedImageFile(file))) {
			await insertDropped();
			return;
		}
		const ret = await e.loadSceneOrLibraryFromBlob(file, ed.state, elements, null).catch((error: Error) => (sceneImage ? null : Promise.reject(error)));
		if (ret?.type !== e.MIME_TYPES.excalidraw) {
			await insertDropped();
			return;
		}
		e.syncInvalidIndices(elements.concat(ret.data.elements));
		ed.store.scheduleMicroAction({ action: e.CaptureUpdateAction.NEVER, elements, appState: undefined });
		syncActionResult(ed, { ...ret.data, appState: { ...(ret.data.appState || ed.state), isLoading: false }, captureUpdate: e.CaptureUpdateAction.IMMEDIATELY });
		ed.host.fonts?.loadSceneFonts?.().then(() => ed.repaint());
		setState(ed, { toast: { message: e.t('fileDrop.replacedToast', { shortcut: e.getShortcutKey('CtrlOrCmd+Z') }), closable: true, duration: 8000 } });
		ed.repaint();
	} catch (error) {
		setState(ed, { isLoading: false, errorMessage: e.t('alerts.couldNotLoadInvalidFile') });
		ed.repaint();
	}
}
