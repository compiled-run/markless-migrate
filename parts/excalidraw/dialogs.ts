// The dialogs App.tsx opens through appState.openDialog, as convert recorded them for the declared states of lib/site/states.json;
// Modal and Dialog's own behaviour: Escape or a press on the backdrop closes, focus moves in on open and goes back on close.
import { loadScene, saveToDisk } from './files.ts';
import { runAction, type Action } from './menus.ts';
import { paletteKey, startPalette } from './palette.ts';
import { startSearch, stopSearch } from './search.ts';
import { setState, showDeclared, type Editor, type El } from './state.ts';

/** openDialog's name (and the clear-canvas confirmation, an atom upstream) -> the declared state that shows that dialog. */
const DIALOGS: Readonly<Record<string, string>> = { help: 'help-open', imageExport: 'export-image-open', jsonExport: 'save-to-open', commandPalette: 'command-palette-open', clearCanvas: 'reset-canvas-open' };
/** The declared state of a dialog: the image export's as a browser without the File System Access API shows it (its file name field), where the page has none. */
const declaredOf = (ed: Editor, name: string): string | undefined => (name === 'imageExport' && !ed.e.nativeFileSystemSupported ? 'export-image-open-no-file-system' : DIALOGS[name]);
// OverwriteConfirmDialog (overwriteConfirmStateAtom): the confirmation openConfirmModal opens, by editor; its declared state.
const CONFIRM = 'open-confirm-open';
const confirming = new WeakSet<Editor>();
/** The main menu items that open a dialog, by test id (DefaultItems). */
const ITEMS: Readonly<Record<string, string>> = { 'help-menu-item': 'help', 'image-export-button': 'imageExport', 'json-export-button': 'jsonExport', 'command-palette-button': 'commandPalette', 'clear-canvas-button': 'clearCanvas' };
const MODAL = '.Modal[role="dialog"]';
const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const returnTo = new WeakMap<Editor, Element | null>();

/** Dialog's effect once its island mounts: the first focusable other than the close button, else the first. The page renders the
 * declared state after the event's handlers (in a microtask, or a frame or more later), so the island is waited for. */
function focusOnMount(): void {
	const focus = (): boolean => {
		const island = document.querySelector(`${MODAL} .Island`);
		if (!island) return false;
		const focusable = [...island.querySelectorAll<HTMLElement>(FOCUSABLE)];
		(focusable[1] ?? focusable[0])?.focus();
		return true;
	};
	const frames = (left: number) => requestAnimationFrame(() => void (focus() || (left > 0 && frames(left - 1))));
	void Promise.resolve().then(() => focus() || frames(30));
}

export function openDialog(ed: Editor, name: string): void {
	const declared = declaredOf(ed, name);
	if (!declared) return;
	if (ed.state.openDialog?.name) closeDialog(ed, false);
	// ShareDialog closes itself when App opens a dialog.
	closeShare(ed);
	returnTo.set(ed, document.activeElement);
	if (name === 'commandPalette') startPalette(ed);
	setState(ed, { openDialog: { name }, openMenu: null });
	showDeclared(ed, declared, true);
	focusOnMount();
	ed.repaint();
}

// excalidraw-app's ShareDialog (shareDialogStateAtom, not appState): its type -> the declared state that shows it.
const SHARE: Readonly<Record<string, string>> = { collaborationOnly: 'collab-open', share: 'share-open' };
const shareOpen = new WeakMap<Editor, string>();

/** setShareDialogState({ isOpen: true, type }); excalidraw-app renders again, so App's onChange runs (and saves). */
function openShare(ed: Editor, type: string): void {
	returnTo.set(ed, document.activeElement);
	shareOpen.set(ed, type);
	setState(ed, {});
	showDeclared(ed, SHARE[type]!, true);
	focusOnMount();
	ed.repaint();
}

/** ShareDialog's handleClose through Dialog's onClose: openMenu cleared, focus back where it was. */
function closeShare(ed: Editor): boolean {
	const type = shareOpen.get(ed);
	if (!type) return false;
	shareOpen.delete(ed);
	setState(ed, { openMenu: null });
	showDeclared(ed, SHARE[type]!, false);
	(returnTo.get(ed) as HTMLElement | null)?.focus?.();
	ed.repaint();
	return true;
}

// excalidraw-app's ErrorDialog (its errorMessage state, not appState): what Export to Link shows on an empty canvas, as onExportToBackend
// throws alerts.cannotExportEmptyCanvas. With a drawing it uploads to json.excalidraw.com, which this port does not do.
const EXPORT_ERROR = 'export-link-error';
const erroring = new WeakSet<Editor>();

/** ErrorDialog's handleClose: the message cleared and the container focused. */
function closeError(ed: Editor): boolean {
	if (!erroring.has(ed)) return false;
	erroring.delete(ed);
	showDeclared(ed, EXPORT_ERROR, false);
	ed.container.focus();
	ed.repaint();
	return true;
}

/** ShareDialog's Export to Link on an empty canvas: the share dialog goes and the error shows. Undefined for any other press. */
function exportLinkClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	const button = shareOpen.get(ed) === 'share' ? target.closest('.ShareDialog__picker__button button') : null;
	if (!button || button.textContent?.trim() !== ed.e.t('exportDialog.link_button') || ed.scene.getNonDeletedElements().length) return undefined;
	shareOpen.delete(ed);
	showDeclared(ed, SHARE.share!, false);
	erroring.add(ed);
	showDeclared(ed, EXPORT_ERROR, true);
	ed.repaint();
	return { close: true };
}

/** openConfirmModal: the confirmation shows, its answer awaited (the menu's LoadScene asks it before loading over a drawing). */
function openConfirm(ed: Editor): void {
	confirming.add(ed);
	returnTo.set(ed, document.activeElement);
	showDeclared(ed, CONFIRM, true);
	ed.repaint();
}

/** OverwriteConfirmDialog's handleClose and handleConfirm: the atom inactive, the promise resolved. */
function closeConfirm(ed: Editor): boolean {
	if (!confirming.has(ed)) return false;
	confirming.delete(ed);
	showDeclared(ed, CONFIRM, false);
	ed.repaint();
	return true;
}

/** A press in the confirmation: its filled button confirms (the scene loads), Export image and Save to disk run their actions and leave it open, the close button and backdrop close it. */
function confirmClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	if (!confirming.has(ed)) return undefined;
	if (target.closest('.OverwriteConfirm__Description .ExcButton')) {
		closeConfirm(ed);
		loadScene(ed);
		return { close: true };
	}
	const action = target.closest('.OverwriteConfirm__Actions__Action');
	if (action && target.closest('.ExcButton')) {
		const title = action.querySelector('h4')?.textContent?.trim();
		if (title === ed.e.t('overwriteConfirm.action.exportToImage.title')) {
			// ExportToImage: actionChangeExportEmbedScene(true), then the image export dialog.
			setState(ed, { exportEmbedScene: true });
			openDialog(ed, 'imageExport');
		} else if (title === ed.e.t('overwriteConfirm.action.saveToDisk.title')) saveToDisk(ed);
		// Excalidraw+'s export uploads to excalidraw.com's Firebase, which the port does not reach.
		return { close: true };
	}
	if (target.closest('.Modal__background') || target.closest('.Dialog__close')) {
		closeConfirm(ed);
		(returnTo.get(ed) as HTMLElement | null)?.focus?.();
		return { close: true };
	}
	return undefined;
}

/** Dialog's onClose: the dialog hidden, focus back where it was. */
export function closeDialog(ed: Editor, refocus = true): void {
	const declared = declaredOf(ed, ed.state.openDialog?.name ?? '');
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
// Each tab of the default sidebar is a declared state of its own: the library and the app's two promo tabs (the search tab is SEARCH).
const TABS: Readonly<Record<string, string>> = { library: 'library-open', comments: 'library-comments-open', presentation: 'library-presentation-open' };
const SIDEBAR = '.default-sidebar';
type OpenSidebar = { readonly name: string; readonly tab?: string } | null;
const tabOf = (el: Element): string | undefined => el.getAttribute('aria-controls')?.split('-content-').pop();

/** LayerUI's isSidebarDockedAndFits: the default sidebar open and docked (always on its search tab) where the editor can fit it narrows the UI by its width. */
export function showSidebarDock(ed: Editor): void {
	const { e, state } = ed;
	const sidebar = state.openSidebar;
	const docked = sidebar?.name === e.DEFAULT_SIDEBAR.name && (sidebar.tab === e.CANVAS_SEARCH_TAB || state.defaultSidebarDockedPreference === true);
	const fits = docked && ed.host.editorInterface.canFitSidebar === true;
	for (const wrapper of ed.container.querySelectorAll<HTMLElement>('.layer-ui__wrapper')) wrapper.style.width = fits ? 'calc(100% - var(--right-sidebar-width))' : '';
}

const isSearch = (ed: Editor, sidebar: OpenSidebar): boolean => sidebar?.name === ed.e.DEFAULT_SIDEBAR.name && sidebar?.tab === ed.e.CANVAS_SEARCH_TAB;

/** appState.openSidebar for the default sidebar: its search tab (always docked) or any other tab, each the declared state that shows it, or closed. */
function setSidebar(ed: Editor, sidebar: OpenSidebar, extra: Partial<Editor['state']> = { openMenu: null }): void {
	const search = isSearch(ed, sidebar);
	if (search && !isSearch(ed, ed.state.openSidebar)) startSearch(ed);
	else if (!search && isSearch(ed, ed.state.openSidebar)) stopSearch(ed);
	setState(ed, { openSidebar: sidebar, ...extra });
	showDeclared(ed, SEARCH, search);
	const open = sidebar?.name === ed.e.DEFAULT_SIDEBAR.name && !search ? TABS[sidebar?.tab ?? ''] : undefined;
	for (const name of Object.values(TABS)) if (name !== open) showDeclared(ed, name, false);
	if (open) showDeclared(ed, open, true);
	ed.repaint();
}

/** The default sidebar opened on its search tab (docked, as the canvas can fit it), or closed. */
function showSearch(ed: Editor, open: boolean): void {
	setSidebar(ed, open ? { name: ed.e.DEFAULT_SIDEBAR.name, tab: ed.e.CANVAS_SEARCH_TAB } : null);
	if (open) requestAnimationFrame(() => document.querySelector<HTMLElement>('.default-sidebar input')?.focus());
	else ed.container.focus();
}

/** actionToggleSearchMenu from the command palette. */
export const openSearch = (ed: Editor): void => showSearch(ed, true);

/** actionToggleSearchMenu (Cmd/Ctrl+F): with the search tab open, its input focused and selected; else the tab opened, unless a dialog is. */
export const searchAction = (ed: Editor): Action => ({
	name: 'searchMenu',
	viewMode: true,
	keyTest: (event) => event[ed.e.KEYS.CTRL_OR_CMD as 'metaKey'] && event.key === ed.e.KEYS.F,
	perform: (_elements, appState) => {
		if (appState.openDialog) return false;
		if (isSearch(ed, appState.openSidebar)) {
			const input = document.querySelector<HTMLInputElement>('.default-sidebar input');
			input?.focus();
			input?.select();
			return false;
		}
		showSearch(ed, true);
		return false;
	},
});

/** Sidebar's closeLibrary: closed unless a dialog is open. */
function closeSidebar(ed: Editor): void {
	if (!document.querySelector('.Dialog')) setSidebar(ed, null, {});
}

/** Whether the default sidebar is docked: always on its search tab, else as the user's preference says, where the editor can fit it. */
const docked = (ed: Editor): boolean => isSearch(ed, ed.state.openSidebar) || ed.state.defaultSidebarDockedPreference === true;

/**
 * DefaultItems' SearchMenu item; SidebarTrigger (the Library button) toggling the default sidebar on its library tab; the sidebar's
 * close and dock buttons (SidebarHeader) and its tab triggers (Sidebar.Tabs' onValueChange).
 */
function sidebarClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	const { e } = ed;
	if (target.closest('[data-testid="search-menu-button"]')) {
		showSearch(ed, true);
		return { close: true };
	}
	if (target.closest('.sidebar-trigger__label-element')) {
		const open = ed.state.openSidebar?.name === e.DEFAULT_SIDEBAR.name;
		setSidebar(ed, open ? null : { name: e.DEFAULT_SIDEBAR.name, tab: e.LIBRARY_SIDEBAR_TAB }, { openMenu: null, openPopup: null });
		return { close: true };
	}
	if (!target.closest(SIDEBAR)) return undefined;
	if (target.closest('[data-testid="sidebar-close"]')) {
		if (isSearch(ed, ed.state.openSidebar)) showSearch(ed, false);
		else setSidebar(ed, null, {});
		return { close: true };
	}
	if (target.closest('[data-testid="sidebar-dock"]')) {
		setState(ed, { defaultSidebarDockedPreference: !docked(ed) });
		ed.repaint();
		return { close: true };
	}
	const tab = target.closest('[role="tab"]');
	const name = tab && tabOf(tab);
	if (!name || name === ed.state.openSidebar?.tab) return tab ? { close: true } : undefined;
	if (name === e.CANVAS_SEARCH_TAB) showSearch(ed, true);
	else setSidebar(ed, { name: e.DEFAULT_SIDEBAR.name, tab: name }, {});
	return { close: true };
}

/** Sidebar's useOutsideClick: a press outside an undocked sidebar (the Library button aside) closes it. */
export function sidebarPointerDown(ed: Editor, target: EventTarget | null): void {
	if (!ed.state.openSidebar || (docked(ed) && ed.host.editorInterface.canFitSidebar) || !(target instanceof Element)) return;
	if (target.closest(SIDEBAR) || target.closest('.sidebar-trigger')) return;
	closeSidebar(ed);
}

/** Sidebar's document keydown: Escape closes an undocked sidebar. */
function sidebarEscape(ed: Editor, event: KeyboardEvent): void {
	if (event.key !== 'Escape' || !ed.state.openSidebar || isSearch(ed, ed.state.openSidebar) || (docked(ed) && ed.host.editorInterface.canFitSidebar)) return;
	closeSidebar(ed);
}

/** What the open sidebar shows of the state: the chosen tab (Radix Tabs' trigger and panel states), docked or not. */
export function showSidebar(ed: Editor): void {
	const tab = ed.state.openSidebar?.tab;
	const isDocked = docked(ed) && ed.host.editorInterface.canFitSidebar === true;
	// LayerUI hides the Library button while the default sidebar is open and docked (the search tab's own state leaves it out).
	const hideTrigger = ed.state.openSidebar?.name === ed.e.DEFAULT_SIDEBAR.name && docked(ed);
	for (const trigger of ed.container.querySelectorAll<HTMLElement>('button.sidebar-trigger__label-element')) if (!trigger.closest(SIDEBAR)) trigger.style.display = hideTrigger ? 'none' : '';
	for (const sidebar of document.querySelectorAll<HTMLElement>(SIDEBAR)) {
		if (sidebar.hasAttribute('data-mm-ancestor') || isSearch(ed, ed.state.openSidebar)) continue;
		sidebar.classList.toggle('sidebar--docked', isDocked);
		sidebar.querySelector('[data-testid="sidebar-dock"]')?.classList.toggle('selected', isDocked);
		for (const trigger of sidebar.querySelectorAll<HTMLElement>('[role="tab"]')) {
			const on = tabOf(trigger) === tab;
			trigger.setAttribute('aria-selected', String(on));
			trigger.setAttribute('data-state', on ? 'active' : 'inactive');
		}
		for (const panel of sidebar.querySelectorAll<HTMLElement>('[role="tabpanel"]')) {
			const on = panel.getAttribute('data-testid') === tab;
			panel.hidden = !on;
			panel.setAttribute('data-state', on ? 'active' : 'inactive');
		}
	}
}

/** LibraryMenuBrowseButton's link: the library site's address and version as captured, with this window's target, the page as referrer, App's id as the token and the theme. */
export function showBrowseLink(ed: Editor): void {
	for (const link of document.querySelectorAll<HTMLAnchorElement>('a.library-menu-browse-button')) {
		const href = link.getAttribute('href');
		if (!href) continue;
		const url = new URL(href);
		url.search = '';
		const version = new URL(href).searchParams.get('version');
		const next = `${url.origin}${url.pathname === '/' ? '' : url.pathname}?target=${window.name || '_blank'}&referrer=${window.location.origin + window.location.pathname}&useHash=true&token=${ed.id}&theme=${ed.state.theme}&version=${version}`;
		if (href !== next) link.setAttribute('href', next);
	}
}

/** A press that opens or closes a dialog: the main menu's items, the footer's Help button, the backdrop, the confirmation's buttons. */
export function dialogClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	const sidebar = sidebarClick(ed, target);
	if (sidebar) return sidebar;
	const confirm = confirmClick(ed, target);
	if (confirm) return confirm;
	if (erroring.has(ed) && (target.closest('.Modal__background') || target.closest('.Dialog__close, .Modal__close'))) {
		closeError(ed);
		return { close: true };
	}
	const exported = exportLinkClick(ed, target);
	if (exported) return exported;
	if (target.closest('.Modal__background')) {
		if (!closeShare(ed)) closeDialog(ed);
		return { close: true };
	}
	// AppWelcomeScreen's and AppMainMenu's Live collaboration open it for collaboration only; the top bar's collab button, with the shareable link.
	const welcomeCollab = target.closest('button.welcome-screen-menu-item')?.querySelector('.welcome-screen-menu-item__text')?.textContent?.trim() === ed.e.t('labels.liveCollaboration');
	if (welcomeCollab || target.closest('[data-testid="collab-button"]') || target.closest('button.collab-button')) {
		openShare(ed, target.closest('button.collab-button') ? 'share' : 'collaborationOnly');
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
	// The Save to dialog's Save to file card runs actionSaveFileToDisk.
	if (ed.state.openDialog?.name === 'jsonExport' && target.closest('button.Card-button')?.getAttribute('title') === ed.e.t('exportDialog.disk_button')) {
		saveToDisk(ed);
		return { close: true };
	}
	// WelcomeScreen's MenuItemLoadScene runs actionLoadScene (the welcome screen shows only with nothing drawn).
	const welcomeItem = target.closest('button.welcome-screen-menu-item');
	if (welcomeItem?.querySelector('.welcome-screen-menu-item__text')?.textContent?.trim() === ed.e.t('buttons.load')) {
		loadScene(ed);
		return { close: true };
	}
	// MainMenu's LoadScene: with nothing drawn the scene loads at once, otherwise once the overwrite confirmation is confirmed. With
	// nothing drawn the menu closes on the click (DropdownMenuItem's select) and opens again with the scene: actionLoadScene's result
	// holds the app state of the click, its openMenu with it.
	if (target.closest('[data-testid="load-button"]')) {
		if (ed.scene.getNonDeletedElements().length) {
			openConfirm(ed);
			return { close: false };
		}
		loadScene(ed, () => reopenMainMenu(ed));
		return { close: true };
	}
	const item = target.closest('[data-testid]');
	const name = item && ITEMS[item.getAttribute('data-testid')!];
	if (!name) return undefined;
	openDialog(ed, name);
	return { close: true };
}

/** The main menu opened again as its shown trigger opens it (the desktop and phone layouts each have one). */
function reopenMainMenu(ed: Editor): void {
	const trigger = [...ed.container.querySelectorAll<HTMLElement>('[data-testid="main-menu-trigger"]')].find((el) => el.checkVisibility?.() ?? true);
	// The dropdown opens on the trigger's pointerdown, as Radix's does.
	if (trigger && trigger.getAttribute('aria-expanded') !== 'true') trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: 'mouse' }));
}

/** Modal's Escape, and App.onKeyDown's ? (help), Cmd/Ctrl+Shift+E (export image), Cmd/Ctrl+Delete (reset the canvas) and the command palette's keys. */
export function dialogKey(ed: Editor, event: KeyboardEvent): boolean {
	const { KEYS } = ed.e;
	const cmd = event[KEYS.CTRL_OR_CMD as 'metaKey'];
	if (paletteKey(ed, event)) return true;
	// Modal's own keydown: Escape closes the error only from inside it.
	if (event.key === 'Escape' && (event.target as Element | null)?.closest?.('.Modal') && closeError(ed)) return true;
	if (event.key === 'Escape' && closeShare(ed)) return true;
	if (ed.state.openDialog?.name && event.key === 'Escape') {
		closeDialog(ed);
		return true;
	}
	if (event.key === 'Escape' && closeConfirm(ed)) return true;
	// Sidebar's own listener; the key goes on to the editor.
	sidebarEscape(ed, event);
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
