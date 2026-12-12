// The dialogs App.tsx opens through appState.openDialog, as convert recorded them for the declared states of lib/site/states.json;
// Modal and Dialog's own behaviour: Escape or a press on the backdrop closes, focus moves in on open and goes back on close.
import { closeLayer, layerOf } from '../layer.ts';
import { loadScene, saveToDisk } from './files.ts';
import { closePopover } from './properties.ts';
import { runAction, type Action } from './menus.ts';
import { paletteKey, startPalette } from './palette.ts';
import { startSearch, stopSearch } from './search.ts';
import { phoneShown } from './phone.ts';
import { pauseSave, resumeSave } from './storage.ts';
import { afterDeclared, setState, showDeclared, type Editor, type El } from './state.ts';

/** openDialog's name (and the clear-canvas confirmation, an atom upstream) -> the declared state that shows that dialog. */
const DIALOGS: Readonly<Record<string, string>> = { help: 'help-open', imageExport: 'export-image-open', jsonExport: 'save-to-open', commandPalette: 'command-palette-open', clearCanvas: 'reset-canvas-open' };
// Dialog on a phone (isFullscreen): a Close button in its island, captured at the phone's width.
const PHONE_DIALOGS: Readonly<Record<string, string>> = { help: 'phone-help-open', jsonExport: 'phone-save-to-open' };
/** The declared state of a dialog: the phone's where the phone layout shows; the image export's as a browser without the File System Access API shows it (its file name field), where the page has none. */
const declaredOf = (ed: Editor, name: string): string | undefined => (phoneShown(ed) && PHONE_DIALOGS[name]) || (name === 'imageExport' && !ed.e.nativeFileSystemSupported ? 'export-image-open-no-file-system' : DIALOGS[name]);
// The declared state each editor's open dialog shows, hidden on close whichever layout shows then.
const shownDialog = new WeakMap<Editor, string>();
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
		// The shown dialog's island: a state's markup another dialog holds (the room inside the share picker's dialog) stays hidden there.
		const island = [...document.querySelectorAll<HTMLElement>(`${MODAL} .Island`)].find((el) => el.checkVisibility?.() ?? el.offsetParent !== null);
		if (!island) return false;
		const focusable = [...island.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.checkVisibility?.() ?? true);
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
	closeMainMenu(ed);
	shownDialog.set(ed, declared);
	showDeclared(ed, declared, true);
	focusOnMount();
	ed.repaint();
}

// excalidraw-app's ShareDialog (shareDialogStateAtom, not appState): its type -> the declared state that shows it.
const SHARE: Readonly<Record<string, string>> = { collaborationOnly: 'collab-open', share: 'share-open' };
const PHONE_SHARE: Readonly<Record<string, string>> = { collaborationOnly: 'phone-collab-open' };
// The share dialog's type, and the declared state that shows it.
const shareOpen = new WeakMap<Editor, string>();
const shareShown = new WeakMap<Editor, string>();
const shareStateOf = (ed: Editor, type: string): string => (phoneShown(ed) && PHONE_SHARE[type]) || SHARE[type]!;

/** setShareDialogState({ isOpen: true, type }); excalidraw-app renders again, so App's onChange runs (and saves). */
function openShare(ed: Editor, type: string): void {
	returnTo.set(ed, document.activeElement);
	shareOpen.set(ed, type);
	setState(ed, {});
	// ShareDialog shows the running room (ActiveRoomDialog) rather than the picker.
	const shown = sessions.has(ed) ? sessionState(ed) : shareStateOf(ed, type);
	shareShown.set(ed, shown);
	showDeclared(ed, shown, true);
	if (sessions.has(ed)) afterDeclared(ed, new Set([shown]), () => showSession(ed));
	focusOnMount();
	ed.repaint();
}

/** ShareDialog's handleClose through Dialog's onClose: openMenu cleared, focus back where it was. */
function closeShare(ed: Editor): boolean {
	const type = shareOpen.get(ed);
	if (!type) return false;
	shareOpen.delete(ed);
	setState(ed, { openMenu: null });
	showDeclared(ed, shareShown.get(ed) ?? SHARE[type]!, false);
	shareShown.delete(ed);
	// The session goes on with its dialog closed.
	for (const name of SESSIONS) showDeclared(ed, name, false);
	hidePicker(ed);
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
	// setErrorMessage("") renders ExcalidrawApp again, and with it the editor: its componentDidUpdate's onChange saves.
	ed.save?.();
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
	// setErrorMessage renders ExcalidrawApp again, and with it the editor (its props are new functions on every render): its
	// componentDidUpdate's onChange saves, though the editor's own state did not change.
	ed.save?.();
	return { close: true };
}

// Collab's startCollaboration up to the request it makes: a user name (kept in local storage), the room's id and key in the address,
// saving paused, and the socket.io client's socket to the room server (VITE_APP_WS_SERVER_URL), opened as it opens it. What the
// session does over that socket, and the room's Firebase reads and writes, are not ported. The dialog shows the room
// (ActiveRoomDialog, the declared state collab-session) and the toolbar its laser pointer.
const SESSION = 'collab-session';
// The phone's share dialog is its own capture (phone-collab-open), and so is the room it shows.
const PHONE_SESSION = 'phone-collab-session';
const SESSIONS = [SESSION, PHONE_SESSION] as const;
const sessionState = (ed: Editor): string => (phoneShown(ed) ? PHONE_SESSION : SESSION);
const ROOM_SOCKET = 'wss://oss-collab.excalidraw.com/socket.io/?EIO=4&transport=websocket';
const ROOM_ID_BYTES = 10;
const sessions = new WeakMap<Editor, { socket: WebSocket; link: string; name: string }>();
// The picker's declared state the session was started from, kept on under the session's.
const sessionPickers = new WeakMap<Editor, string>();
const hidePicker = (ed: Editor): void => {
	const picker = sessionPickers.get(ed);
	sessionPickers.delete(ed);
	if (picker) showDeclared(ed, picker, false);
};

/** startCollaboration: a name if the user has none, generateCollaborationLinkData and pushState, the socket. */
async function startSession(ed: Editor): Promise<void> {
	const key = ed.e.STORAGE_KEYS.LOCAL_STORAGE_COLLAB;
	let name = '';
	try {
		name = (JSON.parse(localStorage.getItem(key) ?? 'null') as { username?: string } | null)?.username ?? '';
	} catch {}
	if (!name) {
		name = ed.e.getRandomUsername();
		localStorage.setItem(key, JSON.stringify({ username: name }));
	}
	const id = [...crypto.getRandomValues(new Uint8Array(ROOM_ID_BYTES))].map((b) => b.toString(16).padStart(2, '0')).join('');
	const cryptoKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 128 }, true, ['encrypt', 'decrypt']);
	const roomKey = (await crypto.subtle.exportKey('jwk', cryptoKey)).k!;
	const link = `${window.location.origin}${window.location.pathname}#room=${id},${roomKey}`;
	window.history.pushState({}, 'Excalidraw', link);
	pauseSave(ed);
	const socket = new WebSocket(ROOM_SOCKET);
	// The socket's connect_error runs fallbackInitializationHandler: initializeRoom fetches the room's scene (loadFromFirebase's getDoc).
	// socket.io's connect_error comes for any failure to connect: an error, or a close before the socket opened.
	let settled = false;
	socket.addEventListener('open', () => void (settled = true), { once: true });
	const fail = () => {
		if (settled) return;
		settled = true;
		loadRoomScene(id);
	};
	socket.addEventListener('error', fail, { once: true });
	socket.addEventListener('close', fail, { once: true });
	sessions.set(ed, { socket, link, name });
	// A new room: the scene's elements again through updateScene (saved images marked pending, not an undo step). The scene's nonce
	// moves, so the interactive canvas renders again, its label in the language now chosen with it.
	const elements = ed.scene.getElementsIncludingDeleted().map((element: El) => (ed.e.isImageElement(element) && element.status === 'saved' ? ed.e.newElementWith(element, { status: 'pending' }) : element));
	ed.store.scheduleAction(ed.e.CaptureUpdateAction.NEVER);
	ed.scene.replaceAllElements(elements);
	// setActiveRoomLink, which swaps ShareDialog to the room, runs only after startCollaboration's `await import("socket.io-client")`:
	// never in the frame of the press, so the start view stays under the pointer (its hover transition running) at least a frame.
	await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
	const picker = shareShown.get(ed);
	const room = sessionState(ed);
	shareShown.set(ed, room);
	// ShareDialog stays mounted and only its content changes: the room's dialog comes in at rest, not fading in as a new Modal.
	if (picker) atRestWhenShown();
	// The picker's state stays on under the session's: convert writes the room inside the picker's dialog, so the dialog stays
	// mounted (ShareDialog only changes its content). Closing the dialog or stopping the session turns it off (hidePicker).
	showDeclared(ed, room, true);
	if (picker) sessionPickers.set(ed, picker);
	ed.repaint();
	// The room's fields show once Markless has rendered the session's state; their values are this session's.
	afterDeclared(ed, new Set([room]), () => showSession(ed));
}

/** The room's Modal, as the page inserts it, ends its fade-ins before it paints: Modal__background's and Modal__content's last frames. */
function atRestWhenShown(): void {
	const rest = (modal: Element) => {
		const background = modal.querySelector<HTMLElement>('.Modal__background');
		const content = modal.querySelector<HTMLElement>('.Modal__content');
		if (background) background.style.animation = 'none';
		if (content) Object.assign(content.style, { animation: 'none', opacity: '1', transform: 'none' });
	};
	const shown = () => document.querySelector('.ShareDialog__active__header')?.closest('.Modal');
	const now = shown();
	if (now) return rest(now);
	const observer = new MutationObserver(() => {
		const modal = shown();
		if (!modal) return;
		observer.disconnect();
		rest(modal);
	});
	observer.observe(document.body, { childList: true, subtree: true });
	setTimeout(() => observer.disconnect(), 1000);
}

// The room's store (excalidraw-app's firebase config): getDoc(doc(firestore, "scenes", roomId)) as Firestore's REST batchGet.
const ROOM_STORE = 'https://firestore.googleapis.com/v1/projects/excalidraw-room-persistence/databases/(default)/documents';

// excalidraw-app's firebase app (VITE_APP_FIREBASE_CONFIG's appId), and the user agent its bundled SDK (firebaseSDK.ts: app,
// Firestore and Storage) registers.
const FIREBASE_APP_ID = '1:654800341332:web:4a692de832b55bd57ce0c1';
const FIREBASE_AGENT = 'fire-core/0.11.1 fire-core-esm2017/0.11.1 fire-js/ fire-js-all-app/11.3.1 fire-fst/4.7.8 fire-fst-esm2017/4.7.8 fire-gcs/0.13.6 fire-gcs-esm2017/0.13.6';
const HEARTBEAT_DB = 'firebase-heartbeat-database';
// The Save to dialog with its Excalidraw+ export under way (lib/site/states.json).
const EPLUS_EXPORTING = 'eplus-exporting';
const PHONE_EPLUS_EXPORTING = 'phone-eplus-exporting';
const HEARTBEAT_STORE = 'firebase-heartbeat-store';

/**
 * What initializing the firebase app and its first service (getFirestore) leaves in the browser: the SDK's heartbeat for today,
 * kept in its IndexedDB under the app's key ("[DEFAULT]!" and the appId), one per day.
 */
function firebaseHeartbeat(): void {
	const open = indexedDB.open(HEARTBEAT_DB, 1);
	open.onupgradeneeded = () => open.result.createObjectStore(HEARTBEAT_STORE);
	open.onsuccess = () => {
		const db = open.result;
		const store = db.transaction(HEARTBEAT_STORE, 'readwrite').objectStore(HEARTBEAT_STORE);
		const key = `[DEFAULT]!${FIREBASE_APP_ID}`;
		const read = store.get(key);
		read.onsuccess = () => {
			const kept = (read.result as { heartbeats?: { date: string; agent: string }[] } | undefined)?.heartbeats ?? [];
			const date = new Date().toISOString().substring(0, 10);
			if (!kept.some((beat) => beat.date === date)) store.put({ ...(read.result ?? {}), heartbeats: [...kept, { date, agent: FIREBASE_AGENT }] }, key);
		};
		read.transaction!.oncomplete = () => db.close();
	};
}

/** loadFromFirebase's read of the room's scene, after _loadFirestore initialized the app; what it answers is not used here (a room just made holds none). */
function loadRoomScene(roomId: string): void {
	firebaseHeartbeat();
	const request = new XMLHttpRequest();
	request.open('POST', `${ROOM_STORE}:batchGet`);
	request.setRequestHeader('Content-Type', 'text/plain');
	request.send(JSON.stringify({ documents: [`projects/excalidraw-room-persistence/databases/(default)/documents/scenes/${roomId}`] }));
}

/** ActiveRoomDialog's fields: the user's name and the room's link. */
/** ActiveRoomDialog's fields: the name and the room's link are this session's, in the attribute too, as React writes a controlled input's value. */
function showSession(ed: Editor): void {
	const session = sessions.get(ed);
	if (!session) return;
	const [nameField, linkField] = [...document.querySelectorAll<HTMLInputElement>('.ShareDialog input')].filter((input) => input.checkVisibility());
	if (nameField && nameField !== document.activeElement) {
		nameField.value = session.name;
		nameField.setAttribute('value', session.name);
	}
	if (linkField) {
		linkField.value = session.link;
		linkField.setAttribute('value', session.link);
	}
}

/** ActiveRoomDialog's name field: Collab.setUsername, saved as saveUsernameToLocalStorage saves it. */
export function sessionInput(ed: Editor, target: Element): boolean {
	const session = sessions.get(ed);
	if (!session || !(target instanceof HTMLInputElement) || target.readOnly || !target.closest('.ShareDialog')) return false;
	session.name = target.value;
	target.setAttribute('value', target.value);
	try {
		localStorage.setItem(ed.e.STORAGE_KEYS.LOCAL_STORAGE_COLLAB, JSON.stringify({ username: target.value }));
	} catch {}
	return true;
}

/** ActiveRoomDialog's Stop session: stopCollaboration asks first (collabStopOverridePrompt); confirmed, the room leaves the address and the socket closes, and the dialog closes. */
function stopSession(ed: Editor): void {
	const session = sessions.get(ed);
	if (!session || !window.confirm(ed.e.t('alerts.collabStopOverridePrompt'))) return;
	window.history.pushState({}, 'Excalidraw', window.location.origin);
	session.socket.close();
	sessions.delete(ed);
	resumeSave(ed);
	shareOpen.delete(ed);
	shareShown.delete(ed);
	for (const name of SESSIONS) showDeclared(ed, name, false);
	hidePicker(ed);
	(returnTo.get(ed) as HTMLElement | null)?.focus?.();
	ed.repaint();
}

/** Presses in the share dialog that start or stop a session. Undefined for any other. */
function sessionClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	const button = target.closest('.ShareDialog button');
	const label = button?.textContent?.trim();
	if (!label) return undefined;
	if (shareOpen.has(ed) && !sessions.has(ed) && label === ed.e.t('roomDialog.button_startSession')) {
		void startSession(ed);
		return { close: true };
	}
	if (sessions.has(ed) && label === ed.e.t('roomDialog.button_stopSession')) {
		stopSession(ed);
		return { close: true };
	}
	if (sessions.has(ed) && label === ed.e.t('buttons.copyLink')) {
		copyRoomLink(ed, button as HTMLButtonElement);
		return { close: true };
	}
	return undefined;
}

// useCopyStatus's TIMEOUT: how long the copy button shows it copied.
const COPIED_MS = 2000;
const copiedTimers = new WeakMap<HTMLButtonElement, number>();

// FilledButton's status icon for success: tablerCheckIcon, as createIcon draws it with tablerIconProps.
const SVG = 'http://www.w3.org/2000/svg';
const CHECK_ICON = {
	svg: { 'aria-hidden': 'true', focusable: 'false', role: 'img', viewBox: '0 0 24 24', class: '', fill: 'none', 'stroke-width': '2', stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
	paths: [{ stroke: 'none', d: 'M0 0h24v24H0z', fill: 'none' }, { d: 'M5 12l5 5l10 -10' }],
};
function statusIcon(): HTMLElement {
	const holder = document.createElement('div');
	holder.className = 'ExcButton__statusIcon';
	const svg = document.createElementNS(SVG, 'svg');
	for (const [name, value] of Object.entries(CHECK_ICON.svg)) svg.setAttribute(name, value);
	for (const attrs of CHECK_ICON.paths) {
		const path = document.createElementNS(SVG, 'path');
		for (const [name, value] of Object.entries(attrs)) path.setAttribute(name, value);
		svg.append(path);
	}
	holder.append(svg);
	return holder;
}

/**
 * ActiveRoomDialog's copyRoomLink and useCopyStatus's onCopy: the link to the clipboard and selected in its field; the button
 * shows success for COPIED_MS: FilledButton's color and status classes in their places, disabled, and the check icon first in its contents.
 */
function copyRoomLink(ed: Editor, button: HTMLButtonElement): void {
	const session = sessions.get(ed);
	if (!session) return;
	void navigator.clipboard?.writeText(session.link).catch(() => {});
	const setStatus = (success: boolean) => {
		button.classList.replace(success ? 'ExcButton--color-primary' : 'ExcButton--color-success', success ? 'ExcButton--color-success' : 'ExcButton--color-primary');
		button.classList.replace(success ? 'ExcButton--status-null' : 'ExcButton--status-success', success ? 'ExcButton--status-success' : 'ExcButton--status-null');
		button.disabled = success;
		const contents = button.querySelector(':scope > .ExcButton__contents');
		const shown = contents?.querySelector(':scope > .ExcButton__statusIcon');
		if (success && contents && !shown) contents.prepend(statusIcon());
		if (!success) shown?.remove();
	};
	clearTimeout(copiedTimers.get(button));
	setStatus(true);
	copiedTimers.set(button, window.setTimeout(() => setStatus(false), COPIED_MS));
	const [, linkField] = [...document.querySelectorAll<HTMLInputElement>('.ShareDialog input')].filter((input) => input.checkVisibility());
	linkField?.select();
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
	const declared = shownDialog.get(ed) ?? declaredOf(ed, ed.state.openDialog?.name ?? '');
	if (!declared) return;
	shownDialog.delete(ed);
	setState(ed, { openDialog: null, openMenu: null });
	showDeclared(ed, declared, false);
	// The Excalidraw+ card's IconButton mounts again with the dialog, not loading.
	for (const name of [EPLUS_EXPORTING, PHONE_EPLUS_EXPORTING]) if (ed.shown.has(name)) showDeclared(ed, name, false);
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
const PHONE_TABS: Readonly<Record<string, string>> = { 'library-open': 'phone-library-open' };
// The search tab chosen in the sidebar the library or a promo tab showed: Radix Tabs switches the tab in that sidebar, so it is the
// tabs' own state (the same sidebar, its search panel shown); SEARCH is the sidebar opened on the search tab from elsewhere.
const TAB_SEARCH = 'library-search-open';
const searchInTabs = new WeakSet<Editor>();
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
	const before = ed.state.openSidebar as OpenSidebar;
	// From a desktop sidebar showing another tab, the search tab shows in that sidebar; it stays there until the sidebar closes.
	if (search && !isSearch(ed, before) && before?.name === ed.e.DEFAULT_SIDEBAR.name && TABS[before?.tab ?? ''] && !phoneShown(ed)) searchInTabs.add(ed);
	else if (!search) searchInTabs.delete(ed);
	if (search && !isSearch(ed, before)) startSearch(ed);
	else if (!search && isSearch(ed, before)) stopSearch(ed);
	setState(ed, { openSidebar: sidebar, ...extra });
	if (extra.openMenu === null) closeMainMenu(ed);
	const inTabs = search && searchInTabs.has(ed);
	showDeclared(ed, SEARCH, search && !inTabs);
	const tab = sidebar?.name === ed.e.DEFAULT_SIDEBAR.name ? (inTabs ? TAB_SEARCH : !search ? TABS[sidebar?.tab ?? ''] : undefined) : undefined;
	// On a phone the sidebar has no dock button and the phone toolbar's trigger shows it pressed: the phone's capture.
	const open = tab && phoneShown(ed) ? (PHONE_TABS[tab] ?? tab) : tab;
	// The tab shown first, then the others off: a tab the page writes inside another's sidebar keeps that sidebar mounted.
	if (open) showDeclared(ed, open, true);
	for (const name of [...Object.values(TABS), ...Object.values(PHONE_TABS), TAB_SEARCH]) if (name !== open) showDeclared(ed, name, false);
	ed.repaint();
}

/** A reload's restored appState.openSidebar (clearAppStateForLocalStorage keeps it for the browser): the sidebar it names shows as it was left. */
export function showSavedSidebar(ed: Editor): void {
	const sidebar = ed.state.openSidebar as OpenSidebar;
	if (sidebar?.name !== ed.e.DEFAULT_SIDEBAR.name) return;
	setSidebar(ed, sidebar, {});
	showSidebar(ed);
	showSidebarDock(ed);
}

/** The default sidebar opened on its search tab (docked, as the canvas can fit it), or closed. */
function showSearch(ed: Editor, open: boolean, focusInput = true): void {
	setSidebar(ed, open ? { name: ed.e.DEFAULT_SIDEBAR.name, tab: ed.e.CANVAS_SEARCH_TAB } : null);
	if (open && focusInput) requestAnimationFrame(() => document.querySelector<HTMLElement>('.default-sidebar input')?.focus());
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
function sidebarClick(ed: Editor, target: Element, byKeyboard = false): { readonly close: boolean } | undefined {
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
	if (name === e.CANVAS_SEARCH_TAB) showSearch(ed, true, false);
	else setSidebar(ed, { name: e.DEFAULT_SIDEBAR.name, tab: name }, {});
	// Radix Tabs: the pressed tab keeps the focus. The tab list the shown tab's state renders holds it now. Chosen from the
	// keyboard, the search tab's SearchMenu mounts with its TextField's selectOnRender: the input takes the focus, selected (a
	// press's mousedown focuses the tab after that).
	afterDeclared(ed, new Set([SEARCH, TAB_SEARCH, ...Object.values(TABS), ...Object.values(PHONE_TABS)]), () => {
		const input = byKeyboard && name === e.CANVAS_SEARCH_TAB ? [...document.querySelectorAll<HTMLInputElement>(`${SIDEBAR} .layer-ui__search input`)].find((el) => el.checkVisibility()) : undefined;
		if (input) {
			input.focus();
			input.select();
			return;
		}
		const shown = [...document.querySelectorAll<HTMLElement>(`${SIDEBAR} [role="tab"]`)].find((el) => tabOf(el) === name && el.checkVisibility());
		if (shown && document.activeElement !== shown) shown.focus();
	});
	return { close: true };
}

/**
 * Radix Tabs in the sidebar from the keyboard: TabsTrigger's onKeyDown chooses its tab on Space and Enter, and the RovingFocusGroup
 * moves the focus along the tab list with the arrows (looping), Home and End, the tab that takes it chosen as it does (automatic
 * activation). The focus then stays on the tab the chosen tab's state renders, as a press keeps it.
 */
export function sidebarTabKey(ed: Editor, target: Element, event: KeyboardEvent): boolean {
	const tab = target.closest<HTMLElement>(`${SIDEBAR} [role="tab"]`);
	if (!tab || event.altKey || event.ctrlKey || event.metaKey) return false;
	if (event.key === ' ' || event.key === 'Enter') {
		event.preventDefault();
		sidebarClick(ed, tab, true);
		return true;
	}
	const list = [...(tab.closest('[role="tablist"]')?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])].filter((t) => !t.hasAttribute('disabled'));
	const at = list.indexOf(tab);
	const to = event.key === 'ArrowRight' ? list[(at + 1) % list.length] : event.key === 'ArrowLeft' ? list[(at - 1 + list.length) % list.length] : event.key === 'Home' ? list[0] : event.key === 'End' ? list[list.length - 1] : undefined;
	if (!to || at < 0) return false;
	event.preventDefault();
	// The focus chooses the tab it lands on (followSidebarTabFocus).
	to.focus();
	return true;
}

/**
 * Radix Tabs' automatic activation: a tab that takes the focus is chosen (TabsTrigger's onFocus), as from the keyboard. Focus a
 * press gives is the press's (its mousedown chose the tab first).
 */
export function followSidebarTabFocus(ed: Editor): void {
	let pressed: EventTarget | null = null;
	document.addEventListener('pointerdown', (event) => void (pressed = event.target), true);
	document.addEventListener('pointerup', () => void (pressed = null), true);
	document.addEventListener('focusin', (event) => {
		const tab = event.target instanceof Element ? event.target.closest<HTMLElement>(`${SIDEBAR} [role="tab"]`) : null;
		if (!tab || tab.getAttribute('aria-selected') === 'true' || tab.hasAttribute('disabled') || !ed.container.ownerDocument.contains(tab)) return;
		if (pressed instanceof Node && tab.contains(pressed)) return;
		sidebarClick(ed, tab, true);
	});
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

/** LibraryMenuBrowseButton's link: the library site's address as captured, VERSIONS.excalidrawLibrary, with this window's target, the page as referrer, App's id as the token and the theme. */
export function showBrowseLink(ed: Editor): void {
	for (const link of document.querySelectorAll<HTMLAnchorElement>('a.library-menu-browse-button')) {
		const href = link.getAttribute('href');
		if (!href) continue;
		const url = new URL(href);
		const next = `${url.origin}${url.pathname === '/' ? '' : url.pathname}?target=${window.name || '_blank'}&referrer=${window.location.origin + window.location.pathname}&useHash=true&token=${ed.id}&theme=${ed.state.theme}&version=${ed.e.VERSIONS.excalidrawLibrary}`;
		if (href !== next) link.setAttribute('href', next);
	}
}

/** A press that opens or closes a dialog: the main menu's items, the footer's Help button, the backdrop, the confirmation's buttons. */
export function dialogClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	// ZoomMenu's trigger (onToggle): openMenu and openPopup cleared with each press, the main menu going with openMenu. The dropdown
	// part opens or closes the zoom menu itself.
	if (target.closest('[data-testid="zoom-menu-trigger"]')) {
		setState(ed, { openMenu: null, openPopup: null });
		closeMainMenu(ed);
		ed.repaint();
		return undefined;
	}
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
	const session = sessionClick(ed, target);
	if (session) return session;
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
	// The Save to dialog's Excalidraw+ card: its IconButton disables itself and shows its Spinner while exportToExcalidrawPlus awaits,
	// and initializing the firebase app for the upload writes the SDK's heartbeat. The upload to excalidraw.com's Storage is never made
	// here, so the button stays as the original's does while its upload gets no answer.
	if (ed.state.openDialog?.name === 'jsonExport' && target.closest('button.Card-button')?.getAttribute('title') === ed.e.t('exportDialog.excalidrawplus_button')) {
		showDeclared(ed, phoneShown(ed) ? PHONE_EPLUS_EXPORTING : EPLUS_EXPORTING, true);
		firebaseHeartbeat();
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

/**
 * appState.openMenu cleared while the main menu shows (SidebarTrigger's onClick sets it to null): MainMenu renders its content only
 * for openMenu "canvas", so it goes, the focus left where it is. A pointer press outside closes it anyway; this is the keyboard's way.
 */
function closeMainMenu(ed: Editor): void {
	for (const trigger of ed.container.querySelectorAll<HTMLElement>('[data-testid="main-menu-trigger"][aria-expanded="true"]')) {
		const content = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
		const layer = content ? layerOf(content) : undefined;
		if (!layer) continue;
		trigger.setAttribute('aria-expanded', 'false');
		trigger.setAttribute('data-state', 'closed');
		closeLayer(layer, true);
	}
}

/**
 * DropdownMenuContent's document keydown, in the capture phase while the menu is open: Escape closes the main menu wherever the
 * focus is (onClickOutside, openMenu cleared), before anything else sees the key. A popover opened from inside it (the canvas
 * background's colour picker) unmounts with it.
 */
export function followMainMenuEscape(ed: Editor): void {
	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape') return;
		const open = [...ed.container.querySelectorAll<HTMLElement>('[data-testid="main-menu-trigger"][aria-expanded="true"]')];
		// With nothing open from inside it, the dropdown part's own Escape closes it; with a picker it opened, wherever the focus is (in
		// the picker or back in the menu), the menu goes with the picker.
		const inner = open.flatMap((trigger) => [...(document.getElementById(trigger.getAttribute('aria-controls') ?? '')?.querySelectorAll('[data-mm-key][aria-expanded="true"]') ?? [])]);
		const inMenu = open.some((trigger) => trigger.contains(document.activeElement) || document.getElementById(trigger.getAttribute('aria-controls') ?? '')?.contains(document.activeElement));
		if (!open.length || (inMenu && !inner.length)) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		for (const trigger of open) {
			const content = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
			for (const inner of content?.querySelectorAll('[data-mm-key][aria-expanded="true"]') ?? []) closePopover(ed, inner);
		}
		setState(ed, { openMenu: null });
		closeMainMenu(ed);
		ed.repaint();
	}, { capture: true });
}

/** A reload's restored appState.openMenu (clearAppStateForLocalStorage keeps it for the browser): the main menu shows open as it was left. */
export function showSavedMenu(ed: Editor): void {
	if (ed.state.openMenu === 'canvas') reopenMainMenu(ed);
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
	// ShareDialog is a Modal too: its Escape is its own keydown, so a key pressed with the focus outside it (on the toolbar) leaves it open.
	if (event.key === 'Escape' && (event.target as Element | null)?.closest?.('.Modal') && closeShare(ed)) return true;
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
