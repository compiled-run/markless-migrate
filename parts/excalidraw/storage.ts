// excalidraw-app's local storage: importFromLocalStorage and the restore initializeScene runs at load, LocalData's debounced save on every
// update, flushed when the page is hidden, blurred or unloaded, and the app theme useHandleAppTheme keeps.
import type { AppState, Editor, El } from './state.ts';

/** importFromLocalStorage, then App.initializeScene's restore of it: the scene a reload starts from, with the theme the app passes in. */
export function restoreSaved(ed: Editor, storage: Storage = localStorage): { elements: El[]; appState: AppState } {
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
	const local = {
		elements: e.restoreElements(Array.isArray(savedElements) ? savedElements : [], null, { repairBindings: true, deleteInvisibleElements: true }),
		appState: e.restoreAppState(savedState ? { ...e.getDefaultAppState(), ...e.clearAppStateForLocalStorage(savedState) } : null, null),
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

/** LocalData.save: debounced by the app's SAVE_TO_LOCAL_STORAGE_TIMEOUT, skipped while the page is hidden, flushed as excalidraw-app flushes it; the app theme is stored at start as useHandleAppTheme does. */
export function startSaving(ed: Editor): void {
	storeTheme(ed, localStorage.getItem(ed.e.STORAGE_KEYS.LOCAL_STORAGE_THEME) || ed.e.THEME.LIGHT);
	const save = ed.e.debounce((elements: readonly El[], appState: AppState) => writeSaved(ed, elements, appState), ed.e.SAVE_TO_LOCAL_STORAGE_TIMEOUT);
	ed.save = () => {
		if (!document.hidden) save(ed.scene.getElementsIncludingDeleted(), ed.state);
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
