// MobileToolbar's ToolPopovers in the phone copy of the toolbar: a tap on a group's button opens its popover and chooses the group's last
// tool; the popover closes on a second tap or a press on the canvas. Each group is a declared phone state (the popover and the compact
// style panel the group's tools show), set only while the phone copy is the one shown.
import { afterDeclared, isLive, setState, showDeclared, type Editor } from './state.ts';
import { setActiveTool, TOOLS } from './toolbar.ts';

const BAR = '.App-bottom-bar';
const POPOVER = '.tool-popover-content';

interface Group {
	/** The declared state with the group's popover open (and, but for selection, the compact style panel its tools show). */
	readonly state: string;
	/** The declared state with the compact style panel shown and the popover closed (its button tapped a second time). */
	readonly panel?: string;
	readonly options: readonly string[];
}

/** The ToolPopovers MobileToolbar renders, by their trigger's test id. */
const GROUPS: Readonly<Record<string, Group>> = {
	'toolbar-selection': { state: 'phone-selection-open', options: ['selection', 'lasso'] },
	'toolbar-freedraw': { state: 'phone-freedraw-open', panel: 'phone-freedraw-panel', options: ['freedraw', 'autoshape'] },
	'toolbar-rectangle': { state: 'phone-shapes-open', panel: 'phone-shapes-panel', options: ['rectangle', 'diamond', 'ellipse'] },
	'toolbar-arrow': { state: 'phone-linear-open', panel: 'phone-linear-panel', options: ['arrow', 'line'] },
};

// Every declared state showPhone sends.
const groupStates: ReadonlySet<string> = new Set([...Object.values(GROUPS).flatMap((g) => [g.state, ...(g.panel ? [g.panel] : [])]), 'phone-text-open']);

/** Tools whose compact style panel is a declared phone state of its own (the Text tool's): its popovers were captured in it. */
const PANELS: Readonly<Record<string, string>> = { 'toolbar-text': 'phone-text-open' };

// Each ToolPopover's isPopupOpen and MobileToolbar's lastActiveGenericShape and lastActiveLinearElement (and the freedraw popover's lastDrawingTool).
const open = new WeakMap<Editor, string | null>();
const last = new WeakMap<Editor, Record<string, string>>();

const bar = (ed: Editor): HTMLElement | null => ed.container.querySelector<HTMLElement>(BAR);
export const phoneShown = (ed: Editor): boolean => {
	const el = bar(ed);
	return el !== null && isLive(el);
};

/** displayedOption: the selection group shows the preferred selection tool, the others the group's last tool. */
function displayed(ed: Editor, testid: string): string {
	const group = GROUPS[testid]!;
	if (testid === 'toolbar-selection') return ed.state.preferredSelectionTool.type;
	const type = last.get(ed)?.[testid];
	return type && group.options.includes(type) ? type : group.options[0]!;
}

/** The useEffects that keep each group's last tool in step with the active tool, however it was chosen. */
function followActiveTool(ed: Editor): void {
	const tools = last.get(ed) ?? {};
	for (const [testid, group] of Object.entries(GROUPS)) if (group.options.includes(ed.state.activeTool.type)) tools[testid] = ed.state.activeTool.type;
	last.set(ed, tools);
}

function choose(ed: Editor, testid: string, type: string): void {
	if (testid === 'toolbar-selection') setState(ed, { preferredSelectionTool: { type, initialized: true } });
	// The popover's choice is the active tool (the selection group's is also the preferred selection tool).
	if (TOOLS[type]) setActiveTool(ed, type);
	followActiveTool(ed);
}

/** A tap in the phone toolbar: a group's button (ToolPopover's onSelect) or a tool in its open popover. False: not the phone toolbar's. */
export function phoneToolClick(ed: Editor, target: Element): boolean {
	const button = target.closest('button[data-testid^="toolbar-"]');
	if (!button?.closest(BAR)) return false;
	const testid = button.getAttribute('data-testid')!;
	const inPopover = button.closest(POPOVER);
	if (inPopover) {
		const owner = Object.keys(GROUPS).find((id) => GROUPS[id]!.options.includes(testid.slice('toolbar-'.length)));
		const type = testid.slice('toolbar-'.length);
		if (owner && ed.state.activeTool.type !== type) choose(ed, owner, type);
		ed.container.focus();
		ed.repaint();
		return true;
	}
	if (!GROUPS[testid]) return false;
	open.set(ed, open.get(ed) === testid ? null : testid);
	choose(ed, testid, displayed(ed, testid));
	ed.container.focus();
	ed.repaint();
	return true;
}

/**
 * ExtraToolsDropdown on the phone: its trigger's onToggle closes the app's menus and popups. The dropdown is the trigger's own layer,
 * which the dropdown part opens, closes on a chosen item, a press outside or Escape (the declared phone-extra-tools-open holds the same
 * menu again and is never shown, so the menu is one).
 */
export function phoneExtraToolsClick(ed: Editor, target: Element): boolean {
	const trigger = target.closest('.App-toolbar__extra-tools-trigger--mobile');
	if (!trigger?.closest(BAR)) return false;
	setState(ed, { openMenu: null, openPopup: null });
	ed.repaint();
	return false;
}

/** app.onPointerDownEmitter: a press on the canvas closes every tool popover and the phone's More tools. */
export function phoneCanvasDown(ed: Editor): void {
	open.set(ed, null);
}

/** What the phone toolbar shows: each group's state, its popover open or not, its button pressed and named for the tool it shows. */
export function showPhone(ed: Editor): void {
	const shown = phoneShown(ed);
	followActiveTool(ed);
	const current = ed.state.activeTool.type;
	// ToolPopover: if the active tool is none of the group's, the popover closes.
	const openGroup = open.get(ed);
	if (openGroup && !GROUPS[openGroup]!.options.includes(current)) open.set(ed, null);
	for (const [testid, group] of Object.entries(GROUPS)) {
		const isOpen = open.get(ed) === testid;
		// The popover shows only while open; with it closed, the group's tool still shows its compact style panel.
		showDeclared(ed, group.state, shown && isOpen);
		if (group.panel) showDeclared(ed, group.panel, shown && !isOpen && group.options.includes(current));
	}
	for (const [testid, state] of Object.entries(PANELS)) showDeclared(ed, state, shown && current === testid.slice('toolbar-'.length));
	const root = bar(ed);
	if (!root || !shown) return;
	for (const button of root.querySelectorAll('button[data-testid^="toolbar-"][aria-pressed]')) {
		const testid = button.getAttribute('data-testid')!;
		if (button.closest(POPOVER)) {
			const on = testid === `toolbar-${current}`;
			button.setAttribute('aria-pressed', String(on));
			button.classList.toggle('ToolIcon--checked', on);
			continue;
		}
		const type = GROUPS[testid] ? displayed(ed, testid) : testid.slice('toolbar-'.length);
		const on = type === current;
		// A group or tool whose declared state holds the compact panel keeps the page's own choice off it, so the panel is not written twice.
		button.dispatchEvent(new CustomEvent('mmset', { detail: on && !PANELS[testid] && (!GROUPS[testid] || testid === 'toolbar-selection') }));
		// The page keeps the selection popover the choice's tap opens in a state of its own: told whether it is open.
		if (testid === 'toolbar-selection') button.dispatchEvent(new CustomEvent('mmopened', { detail: shown && open.get(ed) === testid }));
		button.setAttribute('aria-pressed', String(on));
		button.classList.toggle('ToolIcon--checked', on);
		// A group's or panel tool's own toggle is told off (above), so Markless renders its pressed state off when it renders that
		// change: pressed again after that render, as the original shows the chosen tool's button.
		if (on && (PANELS[testid] || (GROUPS[testid] && testid !== 'toolbar-selection'))) {
			const press = () => {
				button.setAttribute('aria-pressed', 'true');
				button.classList.add('ToolIcon--checked');
			};
			afterDeclared(ed, groupStates, press);
			requestAnimationFrame(() => requestAnimationFrame(press));
		}
		if (!GROUPS[testid]) continue;
		const title = ed.e.t(`toolBar.${type}`);
		const label = title.charAt(0).toUpperCase() + title.slice(1);
		button.setAttribute('title', label);
		button.setAttribute('aria-label', label);
	}
}
