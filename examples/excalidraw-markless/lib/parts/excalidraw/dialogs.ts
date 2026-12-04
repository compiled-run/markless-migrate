// The dialogs App.tsx opens through appState.openDialog, as convert recorded them for the declared states of lib/site/states.json;
// Modal and Dialog's own behaviour: Escape or a press on the backdrop closes, focus moves in on open and goes back on close.
import { runAction } from './menus.ts';
import { paletteKey, startPalette } from './palette.ts';
import { startSearch, stopSearch } from './search.ts';
import { setState, showDeclared, type Editor, type El } from './state.ts';

/** openDialog's name (and the clear-canvas confirmation, an atom upstream) -> the declared state that shows that dialog. */
const DIALOGS: Readonly<Record<string, string>> = { help: 'help-open', imageExport: 'export-image-open', jsonExport: 'save-to-open', commandPalette: 'command-palette-open', clearCanvas: 'reset-canvas-open' };
/** The main menu items that open a dialog, by test id (DefaultItems). */
const ITEMS: Readonly<Record<string, string>> = { 'help-menu-item': 'help', 'image-export-button': 'imageExport', 'json-export-button': 'jsonExport', 'command-palette-button': 'commandPalette', 'clear-canvas-button': 'clearCanvas' };
const MODAL = '.Modal[role="dialog"]';
const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const returnTo = new WeakMap<Editor, Element | null>();

export function openDialog(ed: Editor, name: string): void {
	const declared = DIALOGS[name];
	if (!declared) return;
	if (ed.state.openDialog?.name) closeDialog(ed, false);
	returnTo.set(ed, document.activeElement);
	if (name === 'commandPalette') startPalette(ed);
	setState(ed, { openDialog: { name }, openMenu: null });
	showDeclared(ed, declared, true);
	// Dialog's effect once its island mounts: the first focusable other than the close button, else the first.
	requestAnimationFrame(() => {
		const island = document.querySelector(`${MODAL} .Island`);
		const focusable = island ? [...island.querySelectorAll<HTMLElement>(FOCUSABLE)] : [];
		(focusable[1] ?? focusable[0])?.focus();
	});
	ed.repaint();
}

/** Dialog's onClose: the dialog hidden, focus back where it was. */
export function closeDialog(ed: Editor, refocus = true): void {
	const declared = DIALOGS[ed.state.openDialog?.name ?? ''];
	if (!declared) return;
	setState(ed, { openDialog: null, openMenu: null });
	showDeclared(ed, declared, false);
	if (refocus) (returnTo.get(ed) as HTMLElement | null)?.focus?.();
	ed.repaint();
}

/** actionClearCanvas's perform (no image cache here), as the confirmation's onConfirm runs it. */
function clearCanvas(ed: Editor): void {
	const { e } = ed;
	runAction(ed, {
		name: 'clearCanvas',
		perform: (elements: readonly El[], appState) => ({
			elements: elements.map((element) => e.newElementWith(element, { isDeleted: true })),
			appState: {
				...e.getDefaultAppState(),
				files: {},
				theme: appState.theme,
				penMode: appState.penMode,
				penDetected: appState.penDetected,
				exportBackground: appState.exportBackground,
				exportEmbedScene: appState.exportEmbedScene,
				gridSize: appState.gridSize,
				gridStep: appState.gridStep,
				gridModeEnabled: appState.gridModeEnabled,
				stats: appState.stats,
				colorTopPicks: appState.colorTopPicks,
				fontTopPicks: appState.fontTopPicks,
				activeTool: appState.activeTool.type === 'image' ? { ...appState.activeTool, type: appState.preferredSelectionTool.type } : appState.activeTool,
			},
			captureUpdate: e.CaptureUpdateAction.IMMEDIATELY,
		}),
	});
}

const SEARCH = 'find-on-canvas-open';

/** LayerUI's isSidebarDockedAndFits: the default sidebar open and docked (always on its search tab) where the editor can fit it narrows the UI by its width. */
export function showSidebarDock(ed: Editor): void {
	const { e, state } = ed;
	const sidebar = state.openSidebar;
	const docked = sidebar?.name === e.DEFAULT_SIDEBAR.name && (sidebar.tab === e.CANVAS_SEARCH_TAB || state.defaultSidebarDockedPreference === true);
	const fits = docked && ed.host.editorInterface.canFitSidebar === true;
	for (const wrapper of ed.container.querySelectorAll<HTMLElement>('.layer-ui__wrapper')) wrapper.style.width = fits ? 'calc(100% - var(--right-sidebar-width))' : '';
}

/** The default sidebar opened on its search tab (docked, as the canvas can fit it), or closed. */
function showSearch(ed: Editor, open: boolean): void {
	const { e } = ed;
	if (open) startSearch(ed);
	else stopSearch(ed);
	setState(ed, { openSidebar: open ? { name: e.DEFAULT_SIDEBAR.name, tab: e.CANVAS_SEARCH_TAB } : null, openMenu: null });
	showDeclared(ed, SEARCH, open);
	if (open) requestAnimationFrame(() => document.querySelector<HTMLElement>('.default-sidebar input')?.focus());
	else ed.container.focus();
	ed.repaint();
}

/** actionToggleSearchMenu from the command palette. */
export const openSearch = (ed: Editor): void => showSearch(ed, true);

/** DefaultItems' SearchMenu item opens the search sidebar; its close button closes it. */
function sidebarClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	const open = target.closest('[data-testid="search-menu-button"]') !== null;
	if (!open && !target.closest('.default-sidebar [data-testid="sidebar-close"]')) return undefined;
	showSearch(ed, open);
	return { close: true };
}

/** A press that opens or closes a dialog: the main menu's items, the footer's Help button, the backdrop, the confirmation's buttons. */
export function dialogClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	const sidebar = sidebarClick(ed, target);
	if (sidebar) return sidebar;
	if (target.closest('.Modal__background')) {
		closeDialog(ed);
		return { close: true };
	}
	const answer = ed.state.openDialog?.name === 'clearCanvas' ? target.closest('.confirm-dialog-buttons button') : null;
	if (answer) {
		const confirmed = answer.textContent?.trim() === ed.e.t('buttons.confirm');
		closeDialog(ed, false);
		if (confirmed) clearCanvas(ed);
		ed.container.focus();
		return { close: true };
	}
	if (target.closest('button.help-icon')) {
		openDialog(ed, 'help');
		return { close: true };
	}
	// WelcomeScreen's MenuItemHelp runs actionShortcuts, which opens Help.
	const welcome = target.closest('button.welcome-screen-menu-item');
	if (welcome && welcome.querySelector('.welcome-screen-menu-item__text')?.textContent?.trim() === ed.e.t('helpDialog.title')) {
		openDialog(ed, 'help');
		return { close: true };
	}
	const item = target.closest('[data-testid]');
	const name = item && ITEMS[item.getAttribute('data-testid')!];
	if (!name) return undefined;
	openDialog(ed, name);
	return { close: true };
}

/** Modal's Escape, and App.onKeyDown's ? (help), Cmd/Ctrl+Shift+E (export image), Cmd/Ctrl+Delete (reset the canvas) and the command palette's keys. */
export function dialogKey(ed: Editor, event: KeyboardEvent): boolean {
	const { KEYS } = ed.e;
	const cmd = event[KEYS.CTRL_OR_CMD as 'metaKey'];
	if (paletteKey(ed, event)) return true;
	if (ed.state.openDialog?.name && event.key === 'Escape') {
		closeDialog(ed);
		return true;
	}
	// SearchMenu's window keydown: Escape closes the search sidebar while no dialog or popup is open.
	if (event.key === 'Escape' && ed.state.openSidebar?.tab === ed.e.CANVAS_SEARCH_TAB && !ed.state.openPopup) {
		showSearch(ed, false);
		return true;
	}
	if (!event.altKey && cmd && ((event.shiftKey && event.key.toLowerCase() === KEYS.P) || event.key === KEYS.SLASH)) {
		if (ed.state.openDialog?.name === 'commandPalette') closeDialog(ed);
		else openDialog(ed, 'commandPalette');
		return true;
	}
	if (event.key === KEYS.QUESTION_MARK) {
		openDialog(ed, 'help');
		return true;
	}
	if (event.key.toLowerCase() === KEYS.E && event.shiftKey && cmd) {
		openDialog(ed, 'imageExport');
		return true;
	}
	if (cmd && (event.key === KEYS.BACKSPACE || event.key === KEYS.DELETE)) {
		openDialog(ed, 'clearCanvas');
		return true;
	}
	return false;
}
