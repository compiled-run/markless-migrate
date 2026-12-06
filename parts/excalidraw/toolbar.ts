// The tools as Tools.tsx lists them, setActiveTool, and what the page shows for the active tool (pressed button, lock, cursor, welcome screen).
import { pickImages } from './images.ts';
import { followTool } from './cursor.ts';
import { afterDeclared, setState, showDeclared, type Editor } from './state.ts';

/** Tools.tsx's TOOLS: the keys that choose each tool this editor has. `toggle` tools switch back on a second press of their key. */
export const TOOLS: Readonly<Record<string, { readonly letters: readonly string[]; readonly numeric?: string; readonly toggle?: boolean }>> = {
	hand: { letters: ['h'], toggle: true },
	selection: { letters: ['v'], numeric: '1' },
	rectangle: { letters: ['r'], numeric: '2' },
	diamond: { letters: ['d'], numeric: '3' },
	ellipse: { letters: ['o'], numeric: '4' },
	arrow: { letters: ['a'], numeric: '5' },
	line: { letters: ['l'], numeric: '6' },
	freedraw: { letters: ['p', 'x'], numeric: '7' },
	text: { letters: ['t'], numeric: '8' },
	stickynote: { letters: ['n'] },
	// More tools: chosen as Tools.tsx and ExtraToolsDropdown choose them (the embeddable and magic frame draw nothing here; Shift+X for autoshape is not bound here).
	frame: { letters: ['f'] },
	image: { letters: [], numeric: '9' },
	autoshape: { letters: [] },
	embeddable: { letters: [] },
	laser: { letters: ['k'] },
	lasso: { letters: [] },
	bucketfill: { letters: ['b'] },
	magicframe: { letters: [] },
	eraser: { letters: ['e'], numeric: '0', toggle: true },
};

/** The More tools the declared extra-tool-active state was captured for: its variant per tool (bucket fill is its default). */
const EXTRA_TOOLS: Readonly<Record<string, string>> = { bucketfill: '', autoshape: 'autoshape', frame: 'frame' };

/** findShapeByKey: CapsLock-insensitive, no modifiers (no tool here is bound with shift). */
export function toolForKey(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string | undefined {
	if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return undefined;
	const key = event.key.toLowerCase();
	return Object.keys(TOOLS).find((type) => TOOLS[type]!.letters.includes(key) || TOOLS[type]!.numeric === event.key);
}

const isSelectionLike = (type: string) => type === 'selection' || type === 'lasso';

/** App.tsx's setActiveTool: a toggle tool chosen again goes back to the tool before it; any other tool clears the selection. */
export function setActiveTool(ed: Editor, type: string, toggle = false): void {
	const { activeTool } = ed.state;
	const isToggle = TOOLS[type]?.toggle === true;
	const next =
		toggle && isToggle && activeTool.type === type
			? ed.e.updateActiveTool(ed.state, { ...(activeTool.lastActiveTool || { type: 'selection' }), lastActiveTool: null })
			: isToggle && activeTool.type !== type
				? ed.e.updateActiveTool(ed.state, { type, lastActiveTool: activeTool })
				: ed.e.updateActiveTool(ed.state, { type });
	const resets = { originSnapOffset: null, activeEmbeddable: null, selectedLinearElement: isSelectionLike(next.type) ? ed.state.selectedLinearElement : null, frameToHighlight: null, suggestedBinding: null };
	if (next.type === 'freedraw') ed.store.scheduleCapture();
	if (next.type !== 'selection') setState(ed, { ...resets, activeTool: next, selectedElementIds: ed.e.makeNextSelectedElementIds({}, ed.state), selectedGroupIds: {}, editingGroupId: null, multiElement: null });
	else setState(ed, { ...resets, activeTool: next });
	ed.placing = false;
	ed.toolChanged();
	ed.repaint();
	// The image tool opens the file picker.
	if (next.type === 'image') void pickImages(ed);
}

/** App.tsx's toggleLock: locking keeps the tool; unlocking goes back to selection. */
export function toggleLock(ed: Editor): void {
	const { activeTool } = ed.state;
	setState(ed, { activeTool: { ...activeTool, ...ed.e.updateActiveTool(ed.state, activeTool.locked ? { type: 'selection' } : activeTool), locked: !activeTool.locked } });
	ed.toolChanged();
	ed.repaint();
}

const buttonOf = (el: Element) => el.getAttribute('data-testid')?.slice('toolbar-'.length);

const WELCOME = '.welcome-screen-center, .welcome-screen-decor';
/** The declared states the phone copy of the welcome screen's arm is held away by (the page's condition, as convert captured it). */
const PHONE_WELCOME_AWAY: ReadonlySet<string> = new Set(['phone-freedraw-open', 'phone-shapes-open', 'phone-linear-open', 'phone-scene-drawn', 'phone-shapes-panel', 'phone-linear-panel', 'phone-freedraw-panel', 'phone-shape-selected']);
// The declared states that hold "an element was drawn" (desktop and phone): the welcome screen's arms read them, so no render shows it wrongly.
const DRAWN = ['scene-drawn', 'phone-scene-drawn'];

/** LayerUI in view mode (no toolbar, undo or sidebar trigger): the page's declared state for it. */
export function showViewMode(ed: Editor): void {
	showDeclared(ed, 'view-mode', ed.state.viewModeEnabled === true);
}

/**
 * App.tsx's renderWelcomeScreen: loaded, showWelcomeScreen, the preferred selection tool, no zen mode, and no element ever drawn (deleted
 * ones count). The last is the page's state; the rest is written on what the arm shows.
 */
export function showWelcome(ed: Editor): void {
	for (const name of DRAWN) showDeclared(ed, name, ed.scene.getElementsIncludingDeleted().length > 0);
	const shows = (): boolean => {
		const { state } = ed;
		return !state.isLoading && state.showWelcomeScreen && state.activeTool.type === state.preferredSelectionTool.type && !state.zenModeEnabled;
	};
	const on = shows();
	const write = () => {
		const now = shows();
		for (const el of ed.container.querySelectorAll<HTMLElement>(WELCOME)) if (el.style.display !== (now ? '' : 'none')) el.style.display = now ? '' : 'none';
	};
	// App renders the welcome screen away in the same frame as what the change opens. The phone copy's arm is taken away by the phone
	// toolbar's states (a tool's popover or panel, a selected shape's panel): with one of them sent by the same pass (showPhone's come
	// after this), the screen is hidden as the page renders it, not a frame before.
	if (on) write();
	else queueMicrotask(() => afterDeclared(ed, PHONE_WELCOME_AWAY, write));
}

/**
 * The part's first code, before the engine loads: what App's restore will read (excalidraw-app's importFromLocalStorage, under
 * STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS) decides whether a scene was drawn, so a saved scene's reload never renders the welcome screen again.
 */
export function welcomeBeforeStart(container: HTMLElement): void {
	let saved: unknown = null;
	try {
		saved = JSON.parse(localStorage.getItem('excalidraw') ?? 'null');
	} catch {
		saved = null;
	}
	const drawn = Array.isArray(saved) && saved.some((el) => el && typeof el === 'object' && !(el as { isDeleted?: boolean }).isDeleted);
	if (drawn) for (const name of DRAWN) container.dispatchEvent(new CustomEvent('mmstate', { bubbles: true, detail: { name, on: true } }));
}

/** The page's look of the tool: the chosen button pressed, the lock's state, the canvas cursor (AppCursor.applyForTool) and the welcome screen. */
export function showTool(ed: Editor): void {
	const { activeTool } = ed.state;
	for (const button of ed.container.querySelectorAll('button[data-testid^="toolbar-"][aria-pressed]')) {
		// The phone toolbar's choice is its own (showPhone).
		if (button.closest('.App-bottom-bar')) continue;
		const name = buttonOf(button);
		const on = name === 'lock' ? activeTool.locked === true : name === activeTool.type;
		// The page holds the palette's choice and the lock in Markless state (convert's single-choice group and toggle): it is told first.
		if (button.getAttribute('aria-pressed') !== String(on)) button.dispatchEvent(new CustomEvent('mmset', { detail: on }));
		button.setAttribute('aria-pressed', String(on));
		button.classList.toggle('ToolIcon--checked', on);
	}
	// An extra tool chosen from More tools: the toolbar shows it in the trigger's place, with the panel the tool shows (bucket fill the
	// default, a variant for each other one); not on a phone, whose toolbar is its own.
	const extra = EXTRA_TOOLS[activeTool.type];
	showDeclared(ed, 'extra-tool-active', extra !== undefined && ed.host?.editorInterface?.formFactor !== 'phone', extra || undefined);
	// Toolbar.tsx's trigger is marked selected while a More tools tool is active (the lasso only when it is not the preferred selection tool).
	const type = activeTool.type;
	const selected = ['image', 'frame', 'embeddable', 'autoshape', 'bucketfill', 'laser'].includes(type) || (type === 'lasso' && ed.state.preferredSelectionTool?.type !== 'lasso');
	for (const trigger of ed.container.querySelectorAll('.App-toolbar__extra-tools-trigger:not(.App-toolbar__extra-tools-trigger--mobile)')) trigger.classList.toggle('App-toolbar__extra-tools-trigger--selected', selected);
	followTool(ed);
	showWelcome(ed);
	for (const [id, empty] of [['button-undo', ed.history?.isUndoStackEmpty !== false], ['button-redo', ed.history?.isRedoStackEmpty !== false]] as const) {
		for (const button of ed.container.querySelectorAll(`button[data-testid="${id}"]`)) {
			button.toggleAttribute('disabled', empty);
			// ToolButton sets aria-disabled on its icon too, and the disabled look is keyed off the icon's.
			button.querySelector('.ToolIcon__icon')?.setAttribute('aria-disabled', String(empty));
		}
	}
}
