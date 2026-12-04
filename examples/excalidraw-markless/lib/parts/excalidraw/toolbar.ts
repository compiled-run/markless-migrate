// The tools as Tools.tsx lists them, setActiveTool, and what the page shows for the active tool (pressed button, lock, cursor, welcome screen).
import { followTool } from './cursor.ts';
import { setState, type Editor } from './state.ts';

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
	eraser: { letters: ['e'], numeric: '0', toggle: true },
};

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
}

/** App.tsx's toggleLock: locking keeps the tool; unlocking goes back to selection. */
export function toggleLock(ed: Editor): void {
	const { activeTool } = ed.state;
	setState(ed, { activeTool: { ...activeTool, ...ed.e.updateActiveTool(ed.state, activeTool.locked ? { type: 'selection' } : activeTool), locked: !activeTool.locked } });
	ed.toolChanged();
	ed.repaint();
}

const buttonOf = (el: Element) => el.getAttribute('data-testid')?.slice('toolbar-'.length);

/** The page's look of the tool: the chosen button pressed, the lock's state, the canvas cursor (AppCursor.applyForTool) and the welcome screen (shown while nothing was ever drawn and the selection tool is active). */
export function showTool(ed: Editor): void {
	const { activeTool } = ed.state;
	for (const button of ed.container.querySelectorAll('button[data-testid^="toolbar-"][aria-pressed]')) {
		const name = buttonOf(button);
		const on = name === 'lock' ? activeTool.locked === true : name === activeTool.type;
		// The page holds the palette's choice and the lock in Markless state (convert's single-choice group and toggle): it is told first.
		if (button.getAttribute('aria-pressed') !== String(on)) button.dispatchEvent(new CustomEvent('mmset', { detail: on }));
		button.setAttribute('aria-pressed', String(on));
		button.classList.toggle('ToolIcon--checked', on);
	}
	// A tool's ToolButton puts no aria-disabled on its icon (only the undo and redo buttons do, below).
	for (const icon of ed.container.querySelectorAll('button[data-testid^="toolbar-"] > .ToolIcon__icon[aria-disabled]')) icon.removeAttribute('aria-disabled');
	followTool(ed);
	const welcome = activeTool.type === 'selection' && ed.scene.getElementsIncludingDeleted().length === 0;
	for (const el of ed.container.querySelectorAll<HTMLElement>('.welcome-screen-center, .welcome-screen-decor')) el.style.display = welcome ? '' : 'none';
	for (const [id, empty] of [['button-undo', ed.history?.isUndoStackEmpty !== false], ['button-redo', ed.history?.isRedoStackEmpty !== false]] as const) {
		for (const button of ed.container.querySelectorAll(`button[data-testid="${id}"]`)) {
			button.toggleAttribute('disabled', empty);
			// ToolButton sets aria-disabled on its icon too, and the disabled look is keyed off the icon's.
			button.querySelector('.ToolIcon__icon')?.setAttribute('aria-disabled', String(empty));
		}
	}
}
