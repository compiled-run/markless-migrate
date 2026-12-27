// excalidraw-app's local storage: importFromLocalStorage and the restore initializeScene runs at load, LocalData's debounced save on every
// update, flushed when the page is hidden, blurred or unloaded, the sync between tabs, and the app theme useHandleAppTheme keeps.
import { getFiles, saveFiles, savedButPending } from './file-storage.ts';
import { addMissingFiles, addNewImagesToImageCache, type FileData } from './images.ts';
import { setState, type AppState, type Editor, type El } from './state.ts';

/** excalidraw-app's importFromLocalStorage: the stored elements as saved, and the stored state over the default one (null when none). */
function importFromLocalStorage(ed: Editor, storage: Storage): { elements: El[]; appState: AppState | null } {
	const { e } = ed;
	const keys = e.STORAGE_KEYS;
	const read = (key: string) => {
		try {
			return JSON.parse(storage.getItem(key) ?? 'null');
		} catch {
			return null;
		}
	};
	const savedElements = read(keys.LOCAL_STORAGE_ELEMENTS);
	const savedState = read(keys.LOCAL_STORAGE_APP_STATE);
	return { elements: Array.isArray(savedElements) ? savedElements : [], appState: savedState ? { ...e.getDefaultAppState(), ...e.clearAppStateForLocalStorage(savedState) } : null };
}

/** importFromLocalStorage, then App.initializeScene's restore of it: the scene a reload starts from, with the theme the app passes in. */
export function restoreSaved(ed: Editor, storage: Storage = localStorage): { elements: El[]; appState: AppState } {
	const { e } = ed;
	const saved = importFromLocalStorage(ed, storage);
	const local = {
		elements: e.restoreElements(saved.elements, null, { repairBindings: true, deleteInvisibleElements: true }),
		appState: e.restoreAppState(saved.appState, null),
	};
	const elements = e.restoreElements(local.elements, null, { repairBindings: true, deleteInvisibleElements: true });
	const restored = e.restoreAppState(local.appState, null);
	const preferredSelectionTool = restored.preferredSelectionTool.initialized ? restored.preferredSelectionTool : { type: 'selection', initialized: true };
	const { activeTool } = restored;
	return {
		elements,
		appState: {
			...restored,
			preferredSelectionTool,
			theme: appTheme(ed, storage),
			activeTool: ['image', 'lasso', 'selection'].includes(activeTool.type) ? { ...activeTool, type: preferredSelectionTool.type } : activeTool,
			isLoading: false,
		},
	};
}

/** excalidraw-app's syncData: when the tab is shown or focused and another tab saved later, its scene replaces this one (App.updateScene, not captured). */
export function startTabSync(ed: Editor): void {
	const { e } = ed;
	const sync = e.debounce(() => {
		if (document.hidden || !e.isBrowserStorageStateNewer(e.STORAGE_KEYS.VERSION_DATA_STATE)) return;
		const { elements, appState } = importFromLocalStorage(ed, localStorage);
		if (appState) setState(ed, { ...appState, editingTextElement: ed.state.editingTextElement });
		ed.scene.replaceAllElements(elements);
		ed.store.scheduleAction(e.CaptureUpdateAction.NEVER);
		ed.toolChanged();
		ed.repaint();
	}, e.SYNC_BROWSER_TABS_TIMEOUT);
	window.addEventListener('focus', () => sync());
	document.addEventListener('visibilitychange', () => sync());
}

/**
 * initializeScene's file load: the restored scene's image files read from the file storage, added and drawn; an image whose file is
 * missing is marked as errored (updateStaleImageStatuses), not an undo step.
 */
export async function restoreFiles(ed: Editor): Promise<void> {
	const { e } = ed;
	const ids = [...new Set((e.getInitializedImageElements(ed.scene.getElementsIncludingDeleted()) as El[]).map((element) => element.fileId as string))];
	if (!ids.length) return;
	const { loadedFiles, erroredFiles } = await getFiles(ids);
	if (loadedFiles.length) {
		addMissingFiles(ed, loadedFiles);
		await addNewImagesToImageCache(ed);
	}
	if (!erroredFiles.size) return;
	ed.store.scheduleAction(e.CaptureUpdateAction.NEVER);
	ed.scene.replaceAllElements(ed.scene.getElementsIncludingDeleted().map((element: El) => (e.isInitializedImageElement(element) && erroredFiles.has(element.fileId) ? e.newElementWith(element, { status: 'error' }) : element)));
	ed.repaint();
}

/** useHandleAppTheme: the stored app theme, "system" following the colour scheme, light when unset. */
export function appTheme(ed: Editor, storage: Storage = localStorage): string {
	const stored = storage.getItem(ed.e.STORAGE_KEYS.LOCAL_STORAGE_THEME) || ed.e.THEME.LIGHT;
	if (stored !== 'system') return stored;
	return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? ed.e.THEME.DARK : ed.e.THEME.LIGHT;
}

/** saveDataStateToLocalStorage, without the quota warning the app shows in a toast this page does not have. */
export function writeSaved(ed: Editor, elements: readonly El[], appState: AppState, storage: Storage = localStorage): void {
	const { e } = ed;
	const keys = e.STORAGE_KEYS;
	try {
		const state = e.clearAppStateForLocalStorage(appState);
		if (state.openSidebar?.name === e.DEFAULT_SIDEBAR.name && state.openSidebar.tab === e.CANVAS_SEARCH_TAB) state.openSidebar = null;
		storage.setItem(keys.LOCAL_STORAGE_ELEMENTS, JSON.stringify(e.getNonDeletedElements(elements)));
		storage.setItem(keys.LOCAL_STORAGE_APP_STATE, JSON.stringify(state));
		e.updateBrowserStateVersion(keys.VERSION_DATA_STATE);
		// LocalData's file storage marks its version on every save, images or not.
		e.updateBrowserStateVersion(keys.VERSION_FILES);
	} catch (error) {
		console.error(error);
	}
}

// LocalData.pauseSave("collaboration"): no save to local storage while a collaboration session runs.
const paused = new WeakSet<Editor>();
export const pauseSave = (ed: Editor): void => void paused.add(ed);
export const resumeSave = (ed: Editor): void => void paused.delete(ed);

/** LocalData.save: debounced by the app's SAVE_TO_LOCAL_STORAGE_TIMEOUT, skipped while the page is hidden, flushed as excalidraw-app flushes it; the app theme is stored at start as useHandleAppTheme does. */
export function startSaving(ed: Editor): void {
	storeTheme(ed, localStorage.getItem(ed.e.STORAGE_KEYS.LOCAL_STORAGE_THEME) || ed.e.THEME.LIGHT);
	// LocalData._save: the scene, then its image files; once those are saved, the images still marked pending are marked saved (not an undo step).
	const save = ed.e.debounce(async (elements: readonly El[], appState: AppState, files: Readonly<Record<string, FileData>>) => {
		writeSaved(ed, elements, appState);
		await saveFiles(ed, elements, files);
		let changed = false;
		const next = ed.scene.getElementsIncludingDeleted().map((element: El) => {
			if (!savedButPending(ed, element)) return element;
			changed = true;
			return ed.e.newElementWith(element, { status: 'saved' });
		});
		if (!changed) return;
		ed.store.scheduleAction(ed.e.CaptureUpdateAction.NEVER);
		ed.scene.replaceAllElements(next);
		ed.repaint();
	}, ed.e.SAVE_TO_LOCAL_STORAGE_TIMEOUT);
	ed.save = () => {
		if (!document.hidden && !paused.has(ed)) save(ed.scene.getElementsIncludingDeleted(), ed.state, ed.files);
	};
	const flush = () => save.flush();
	window.addEventListener('unload', flush);
	window.addEventListener('beforeunload', flush);
	window.addEventListener('blur', flush);
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) flush();
	});
}

/** useHandleAppTheme's setAppTheme: the app theme is stored as chosen, and the editor follows it. */
export function storeTheme(ed: Editor, theme: string, storage: Storage = localStorage): void {
	storage.setItem(ed.e.STORAGE_KEYS.LOCAL_STORAGE_THEME, theme);
}
