// The editor's menus as convert captured them (main menu, Preferences, zoom menu, More tools): the Radix menu port opens them, their items
// run the editor's actions, and what an item shows of the state is written into its captured nodes.
import { addMissingFiles, addNewImagesToImageCache, type FileData } from './images.ts';
import { closeFontPicker, openFontPicker } from './font-picker.ts';
import { focusPicker } from './properties.ts';
import { setState, type AppState, type Editor, type El } from './state.ts';
import { appTheme } from './storage.ts';
import { setAppTheme } from './theme.ts';
import { toggleLock } from './toolbar.ts';
import { zoom } from './viewport.ts';

const ITEM = '[role="menuitem"]';
const CHOICE = '.RadioGroup__choice';
const PICK = '[data-testid^="color-top-pick-"]';
// The properties panel's colour swatches share the canvas background swatches' test id.
const isBackgroundPick = (pick: Element | null): pick is Element => pick !== null && pick.closest('.selected-shape-actions') === null;

export interface ActionResult {
	readonly elements?: readonly El[];
	readonly appState?: AppState;
	readonly captureUpdate: string;
	/** Image files the result brings (a loaded scene's), added to the app's or replacing them. */
	readonly files?: Readonly<Record<string, FileData>> | null;
	readonly replaceFiles?: boolean;
}
export interface Action {
	readonly name: string;
	perform(elements: readonly El[], appState: AppState, value: unknown, app: El): ActionResult | false;
	readonly keyTest?: (event: KeyboardEvent, appState: AppState, elements: readonly El[], app: El) => boolean;
	readonly checked?: (appState: AppState) => boolean;
	readonly keyPriority?: number;
	readonly viewMode?: boolean;
}

/** The Preferences toggles Excalidraw has as actions, by their label's key. */
const PREFERENCE_ACTIONS = {
	'buttons.objectsSnapMode': 'actionToggleObjectsSnapMode',
	'labels.toggleGrid': 'actionToggleGridMode',
	'labels.arrowBinding': 'actionToggleArrowBinding',
	'labels.midpointSnapping': 'actionToggleMidpointSnapping',
	'labels.showHints': 'actionToggleShowHints',
} as const;
const TOOL_LOCK = 'labels.preferences_toolLock';

/** The radio rows the main menu and Preferences render (DropdownMenuItemContentRadio), by input name: each choice's value in order. */
const RADIOS: Readonly<Record<string, readonly string[]>> = { theme: ['light', 'dark', 'system'], boxSelectionMode: ['contain', 'overlap'], inputDevice: ['trackpad', 'mouse'] };

export const preferenceActions = (ed: Editor): Action[] => Object.values(PREFERENCE_ACTIONS).map((name) => ed.e[name] as Action);

/** ActionManager.executeAction with App's syncActionResult: the capture, the elements and the state the action returns. */
export function runAction(ed: Editor, action: Action, value?: unknown): void {
	const result = action.perform(ed.scene.getElementsIncludingDeleted(), ed.state, value, ed.host);
	if (result) syncActionResult(ed, result);
}

/** App's syncActionResult: an action that changes neither the elements nor the state still triggers a scene update. */
export function syncActionResult(ed: Editor, result: ActionResult): void {
	ed.store?.scheduleAction(result.captureUpdate);
	if (result.elements) ed.scene.replaceAllElements(result.elements);
	// A result's image files join the app's (or replace them), and their images are cached for drawing.
	if (result.files) {
		addMissingFiles(ed, result.files, result.replaceFiles);
		void addNewImagesToImageCache(ed);
	}
	const stateChanged = result.appState !== undefined || ed.state.contextMenu;
	if (stateChanged) setState(ed, { ...result.appState, contextMenu: null });
	if (!result.elements && !stateChanged) ed.scene.triggerUpdate();
	ed.toolChanged();
	ed.repaint();
}

/** The vendored actions App registers that have a key, beside the port's own (the panel's and the arrange actions). */
const KEYED_ACTIONS = [
	'actionToggleZenMode', 'actionToggleViewMode', 'actionToggleStats', 'actionFlipHorizontal', 'actionFlipVertical', 'actionSelectAll', 'actionCopyStyles',
	'actionPasteStyles', 'actionToggleElementLock', 'actionTextAutoResize', 'actionToggleWrap',
] as const;

/**
 * ActionManager.handleKeyDown: of the registered actions, sorted by keyPriority, the one whose keyTest takes the key (none when two
 * do), and in view mode only an action that runs there.
 */
export function actionForKey(ed: Editor, event: KeyboardEvent, own: readonly Action[] = []): Action | undefined {
	const elements = ed.scene.getElementsIncludingDeleted();
	const matching = [...preferenceActions(ed), ...KEYED_ACTIONS.map((name) => ed.e[name] as Action), ...own]
		.sort((a, b) => (b.keyPriority ?? 0) - (a.keyPriority ?? 0))
		.filter((a) => a.keyTest?.(event, ed.state, elements, ed.host));
	if (matching.length !== 1) return undefined;
	return ed.state.viewModeEnabled && matching[0]!.viewMode !== true ? undefined : matching[0];
}

/** actionZoomToFit, actionZoomToFitSelectionInViewport (both scaled down) and actionZoomToFitSelection (contained): the selection's bounds, or every element's, fitted into the canvas. */
export function zoomToFit(ed: Editor, selectionFirst: boolean, fit: 'scale-down' | 'contain' = 'scale-down'): void {
	const { e } = ed;
	const selected = selectionFirst ? ed.scene.getSelectedElements(ed.state) : [];
	const elements = e.getNonDeletedElements(selected.length ? selected : ed.scene.getElementsIncludingDeleted());
	const result = e.zoomToFitBounds({ bounds: e.getCommonBounds(elements), appState: ed.state, fit, canvasOffsets: ed.host.viewport.getOffsets() });
	runAction(ed, { name: 'zoomToFit', perform: () => ({ ...result, appState: { ...result.appState, ...e.constrainScrollState(result.appState) } }) });
}

/** The zoom actions' keyTest for fitting: Shift+1 fits everything, Shift+2 the selection. */
export function fitForKey(ed: Editor, event: KeyboardEvent): boolean | undefined {
	const { CODES, KEYS } = ed.e;
	if (!event.shiftKey || event.altKey || event[KEYS.CTRL_OR_CMD as 'metaKey' | 'ctrlKey']) return undefined;
	if (event.code === CODES.ONE) return false;
	if (event.code === CODES.TWO) return true;
	return undefined;
}

const labelOf = (item: Element) => item.querySelector('.dropdown-menu-item__text')?.textContent?.trim() ?? '';

/**
 * A press in a menu: what the item does to the editor. `close` is whether the menu then closes as the port closes it
 * (an item chosen); the Preferences toggles keep it open, as their onSelect prevents the close. Undefined: not the editor's.
 */
export function menuClick(ed: Editor, target: Element): { readonly close: boolean } | undefined {
	const { e } = ed;
	const zoomItem = target.closest('[data-testid^="zoom-menu-"]')?.getAttribute('data-testid')?.slice('zoom-menu-'.length);
	if (zoomItem === 'zoomIn' || zoomItem === 'zoomOut' || zoomItem === 'resetZoom') {
		zoom(ed, zoomItem === 'zoomIn' ? 'in' : zoomItem === 'zoomOut' ? 'out' : 'reset');
		return { close: true };
	}
	if (zoomItem === 'zoomToFit' || zoomItem === 'zoomToFitSelectionInViewport') {
		zoomToFit(ed, zoomItem !== 'zoomToFit');
		return { close: true };
	}
	const pick = target.closest(PICK);
	if (isBackgroundPick(pick)) {
		runAction(ed, { name: 'changeViewBackgroundColor', perform: (_, appState, value) => ({ appState: { ...appState, ...(value as AppState) }, captureUpdate: e.CaptureUpdateAction.IMMEDIATELY }) }, { viewBackgroundColor: pick.getAttribute('title') });
		return { close: false };
	}
	const choice = target.closest(CHOICE);
	const input = choice?.querySelector('input');
	const values = input && RADIOS[input.name];
	if (choice && input && values) {
		const value = values[[...choice.parentElement!.querySelectorAll(CHOICE)].indexOf(choice)];
		if (!value) return undefined;
		// RadioGroup's input calls onChange from its change event: a press on the choice already chosen changes nothing. The
		// browser checks the pressed input before the click reaches here, so the state, not the input, tells what was chosen.
		if (chosenChoices(ed)[input.name] === value) return { close: false };
		if (input.name === 'theme') setAppTheme(ed, value);
		else {
			setState(ed, { [input.name]: value });
			ed.repaint();
		}
		return { close: false };
	}
	const item = target.closest(ITEM);
	if (!item) return undefined;
	const label = labelOf(item);
	if (label === e.t(TOOL_LOCK)) {
		toggleLock(ed);
		return { close: false };
	}
	for (const [key, name] of Object.entries(PREFERENCE_ACTIONS)) {
		if (label !== e.t(key)) continue;
		runAction(ed, ed.e[name] as Action);
		return { close: false };
	}
	return undefined;
}

const CANVAS_BACKGROUND = '.color-picker__button.active-color[data-openpopup="canvasBackground"]';
const HEX = 'input.color-picker-input';

/** The colour picker popover a trigger opens, by the trigger's aria-controls; the popover port names it while open. */
const pickerTrigger = (input: Element): Element | null => {
	const dialog = input.closest('[role="dialog"][id]');
	return dialog && document.querySelector(`[aria-controls="${CSS.escape(dialog.id)}"]`);
};

/** ColorInput's changeColor for the canvas background: a colour normalizeInputColor accepts is applied, anything else marks the input. */
export function menuInput(ed: Editor, target: Element): boolean {
	if (!(target instanceof HTMLInputElement) || !target.matches(HEX) || !pickerTrigger(target)?.matches(CANVAS_BACKGROUND)) return false;
	const value = target.value.toLowerCase().trim();
	const color = ed.e.normalizeInputColor(value);
	if (color) runAction(ed, { name: 'changeViewBackgroundColor', perform: (_, appState, v) => ({ appState: { ...appState, ...(v as AppState) }, captureUpdate: ed.e.CaptureUpdateAction.IMMEDIATELY }) }, { viewBackgroundColor: color });
	const invalid = !color && value.length > 0;
	// ColorInput keeps what it read, lowercased and trimmed, as the input's value.
	if (target.value !== value.replace(/^#/, '')) target.value = value.replace(/^#/, '');
	target.setAttribute('aria-invalid', String(invalid));
	target.closest('.color-picker__input-label')?.classList.toggle('has-error', invalid);
	return true;
}

/** Each radio row's chosen value, from the state the rows show. */
function chosenChoices(ed: Editor): Readonly<Record<string, string>> {
	const { e, state } = ed;
	return { theme: localStorage.getItem(e.STORAGE_KEYS.LOCAL_STORAGE_THEME) || appTheme(ed), boxSelectionMode: state.boxSelectionMode, inputDevice: e.resolveInputDevice(state.inputDevice) };
}

/** What the menus show of the state: the radio rows' choice, the canvas background's swatches and the Preferences checks. */
export function showMenus(ed: Editor): void {
	const { e, state } = ed;
	const chosen = chosenChoices(ed);
	for (const input of document.querySelectorAll<HTMLInputElement>(`${CHOICE} > input`)) {
		const values = RADIOS[input.name];
		const choice = input.parentElement!;
		if (!values) continue;
		const on = values[[...choice.parentElement!.querySelectorAll(CHOICE)].indexOf(choice)] === chosen[input.name];
		choice.classList.toggle('active', on);
		input.checked = on;
		input.toggleAttribute('checked', on);
	}
	// TopPicks and the ColorPicker's trigger show each colour as the theme draws it (applyDarkModeFilter in dark mode).
	const shown = (color: string) => e.applyDarkModeFilter(color, state.theme === e.THEME.DARK);
	for (const pick of [...document.querySelectorAll<HTMLElement>(PICK)].filter(isBackgroundPick)) {
		const color = pick.getAttribute('title');
		pick.classList.toggle('active', color === state.viewBackgroundColor);
		if (color) pick.style.setProperty('--swatch-color', shown(color));
	}
	for (const swatch of document.querySelectorAll<HTMLElement>(CANVAS_BACKGROUND)) swatch.style.setProperty('--swatch-color', shown(state.viewBackgroundColor));
	// ColorInput shows the colour without its hash, except while it is being typed in.
	for (const input of document.querySelectorAll<HTMLInputElement>(HEX)) if (input !== document.activeElement && pickerTrigger(input)?.matches(CANVAS_BACKGROUND)) input.value = state.viewBackgroundColor.replace(/^#/, '');
	const checks: Record<string, boolean> = { [e.t(TOOL_LOCK)]: state.activeTool.locked === true };
	for (const [key, name] of Object.entries(PREFERENCE_ACTIONS)) checks[e.t(key)] = (ed.e[name] as Action).checked?.(state) === true;
	for (const item of document.querySelectorAll(`.excalidraw-main-menu-preferences-submenu ${ITEM}`)) {
		const on = checks[labelOf(item)];
		// DropdownMenuItemCheckbox draws checkIcon or an empty box; only the icon captured is on the page, so a check is hidden, never added.
		if (on !== undefined) item.querySelector<SVGElement>('.dropdown-menu-item__icon > svg')?.style.setProperty('visibility', on ? '' : 'hidden');
	}
}

/** MainMenu's onToggle and onSelect: the app's openMenu follows the main menu the menu port opens and closes (and App's onChange saves). */
export function followMainMenu(ed: Editor): void {
	// The desktop and phone layouts each have a trigger (convert's viewport copies).
	const observer = new MutationObserver(([change]) => {
		const open = (change!.target as Element).getAttribute('aria-expanded') === 'true';
		if (open === (ed.state.openMenu === 'canvas')) return;
		setState(ed, open ? { openMenu: 'canvas', openPopup: null, openDialog: null } : { openMenu: null });
		ed.repaint();
	});
	for (const trigger of ed.container.querySelectorAll('[data-testid="main-menu-trigger"]')) observer.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
}

/**
 * DropdownMenuContent's onCloseAutoFocus prevents Radix's return of focus to the trigger: a menu that closes with the focus inside it
 * leaves the focus on the page, as its item goes. The dropdown part returns it; focus that came back to the trigger from the menu goes.
 */
export function followDropdownFocus(ed: Editor): void {
	let before: Element | null = null;
	let now: Element | null = document.activeElement;
	// When the focus last moved, and when the visitor last pressed a key or the pointer: a focus that came after the last input came
	// with the menu closing, one from before it was the visitor's own (the trigger focused, then Escape) and stays.
	let focusedAt = 0;
	let inputAt = 0;
	// What the pointer last went down on: a trigger pressed to close its menu takes the focus as a pressed button does, and keeps it.
	let pressed: Element | null = null;
	const TRIGGERS = '.dropdown-menu-button[aria-haspopup="menu"], .App-toolbar__extra-tools-trigger[aria-haspopup="menu"]';
	document.addEventListener('focusin', (event) => {
		before = now;
		now = event.target as Element;
		focusedAt = performance.now();
		// The dropdown part gives the focus back to the trigger a moment after the menu closed (Escape, an item chosen), when the
		// observer below has already looked: focus that comes back so from inside the menu goes too.
		const trigger = now.closest<HTMLElement>(TRIGGERS);
		if (trigger && trigger === now && trigger.getAttribute('aria-expanded') === 'false' && before?.closest('[role="menu"]') && !trigger.contains(before) && !(pressed && trigger.contains(pressed))) queueMicrotask(() => {
			if (document.activeElement === trigger) trigger.blur();
		});
	}, true);
	document.addEventListener('keydown', () => {
		inputAt = performance.now();
		pressed = null;
	}, true);
	document.addEventListener('pointerdown', (event) => {
		inputAt = performance.now();
		pressed = event.target as Element;
	}, true);
	const observer = new MutationObserver((changes) => {
		for (const change of changes) {
			const trigger = change.target as HTMLElement;
			if (trigger.getAttribute('aria-expanded') !== 'false' || document.activeElement !== trigger) continue;
			if (before?.closest('[role="menu"]') && !trigger.contains(before) && focusedAt >= inputAt) trigger.blur();
		}
	});
	for (const trigger of ed.container.querySelectorAll(TRIGGERS)) observer.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
}

/** ColorPicker's and FontPickerTrigger's onToggle and onClose: the app's openPopup follows the panel popover the popover port opens and closes. */
export function followPopups(ed: Editor): void {
	const observer = new MutationObserver((changes) => {
		let changed = false;
		for (const change of changes) {
			const trigger = change.target as Element;
			// IconPicker's own Popover (the arrowheads): no openPopup of the app's, only the focus on its chosen option.
			const label = trigger.getAttribute('aria-label');
			if (label === 'arrowhead_start' || label === 'arrowhead_end') {
				// Its trigger is marked active while it is open (className={isActive ? "active" : ""}).
				const open = trigger.getAttribute('aria-expanded') === 'true';
				trigger.classList.toggle('active', open);
				if (open) setTimeout(() => focusPicker(ed, trigger));
				continue;
			}
			const type = trigger.getAttribute('data-openpopup');
			if (!type || !ed.container.ownerDocument.contains(trigger)) continue;
			const open = trigger.getAttribute('aria-expanded') === 'true';
			// FontPickerTrigger's IconButton is checked while its popover is open.
			const toggle = trigger.querySelector('[data-testid="font-family-show-fonts"]');
			toggle?.setAttribute('aria-pressed', String(open));
			toggle?.classList.toggle('ToolIcon--checked', open);
			if (type === 'fontFamily' && open && ed.state.openPopup !== type) openFontPicker(ed, trigger);
			else if (type === 'fontFamily' && !open && ed.state.openPopup === type) closeFontPicker(ed);
			// PropertiesPopover's onFocusOutside keeps the focus in the popover while it is open, and its onCloseAutoFocus gives it to
			// the container: focus the layer returned to the trigger goes there.
			const active = document.activeElement;
			// onCloseAutoFocus: the container unless an interactive element outside has the focus (none has it: the body). The trigger
			// a press focused keeps it (the font picker's); a colour picker's content took it back as that press ended.
			const inside = active?.closest('[data-mm-layer]')?.getAttribute('data-mm-layer') === trigger.getAttribute('data-mm-key');
			if (!open && (!active || active === document.body || inside || !ed.e.isInteractive(active))) ed.container.focus();
			// The picker focuses its chosen colour once it has rendered.
			if (open) requestAnimationFrame(() => requestAnimationFrame(() => focusPicker(ed, trigger)));
			if (open && ed.state.openPopup !== type) setState(ed, { openPopup: type });
			else if (!open && ed.state.openPopup === type) setState(ed, { openPopup: null });
			else continue;
			changed = true;
		}
		if (changed) ed.repaint();
	});
	observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
}

/** Toolbar's ExtraToolsDropdown onToggle: each press of More tools closes the app's menus and popups (the dropdown port opens it). */
export function extraToolsClick(ed: Editor, target: Element): void {
	if (!target.closest('.App-toolbar__extra-tools-trigger')) return;
	setState(ed, { openMenu: null, openPopup: null });
	ed.repaint();
}
