// MobileToolbar's ToolPopovers in the phone copy of the toolbar: a tap on a group's button opens its popover and chooses the group's last
// tool; the popover closes on a second tap or a press on the canvas. Each group is a declared phone state (the popover and the compact
// style panel the group's tools show), set only while the phone copy is the one shown.
import { isLive, setState, showDeclared, type Editor } from './state.ts';
import { setActiveTool, TOOLS } from './toolbar.ts';

const BAR = '.App-bottom-bar';
const POPOVER = '.tool-popover-content';

interface Group {
	readonly state: string;
	readonly options: readonly string[];
}

/** The ToolPopovers MobileToolbar renders, by their trigger's test id. */
const GROUPS: Readonly<Record<string, Group>> = {
	'toolbar-selection': { state: 'phone-selection-open', options: ['selection', 'lasso'] },
	'toolbar-freedraw': { state: 'phone-freedraw-open', options: ['freedraw', 'autoshape'] },
	'toolbar-rectangle': { state: 'phone-shapes-open', options: ['rectangle', 'diamond', 'ellipse'] },
	'toolbar-arrow': { state: 'phone-linear-open', options: ['arrow', 'line'] },
};
const EXTRA_TOOLS = 'phone-extra-tools-open';
const MAIN_MENU = 'phone-main-menu-open';
const TOP_BAR = '.App-top-bar';

// Each ToolPopover's isPopupOpen and MobileToolbar's lastActiveGenericShape and lastActiveLinearElement (and the freedraw popover's lastDrawingTool).
const open = new WeakMap<Editor, string | null>();
const last = new WeakMap<Editor, Record<string, string>>();
const extraOpen = new WeakMap<Editor, boolean>();
const menuOpen = new WeakMap<Editor, boolean>();

const bar = (ed: Editor): HTMLElement | null => ed.container.querySelector<HTMLElement>(BAR);
const phoneShown = (ed: Editor): boolean => {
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
	// Lasso and draw-to-shape are not ported: their choice is the popover's, the tool stays.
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

/** ExtraToolsDropdown on the phone: its trigger toggles the dropdown (isOtherShapesMenuOpen); choosing an item or pressing outside closes it. */
export function phoneExtraToolsClick(ed: Editor, target: Element): boolean {
	const trigger = target.closest('.App-toolbar__extra-tools-trigger--mobile');
	if (!trigger?.closest(BAR)) return false;
	extraOpen.set(ed, !extraOpen.get(ed));
	setState(ed, { openMenu: null, openPopup: null });
	ed.repaint();
	return true;
}

/** MainMenu on the phone: its trigger toggles the menu (onToggle sets openMenu); a chosen item, Escape or a press outside closes it. */
export function phoneMainMenuClick(ed: Editor, target: Element): boolean {
	const trigger = target.closest('[data-testid="main-menu-trigger"]');
	if (!trigger?.closest(TOP_BAR)) return false;
	setMainMenu(ed, !menuOpen.get(ed));
	return true;
}

function setMainMenu(ed: Editor, open: boolean): void {
	if (menuOpen.get(ed) === open) return;
	menuOpen.set(ed, open);
	setState(ed, open ? { openMenu: 'canvas', openPopup: null, openDialog: null } : { openMenu: null });
	ed.repaint();
}

/** DropdownMenu's onSelect and onClickOutside: an item chosen in the phone menu, or a press outside it and its trigger, closes it. */
export function phoneMenuPointerDown(ed: Editor, target: EventTarget | null): void {
	if (!(target instanceof Element)) return;
	if (extraOpen.get(ed) && !target.closest(`${BAR} .App-toolbar__extra-tools-dropdown, ${BAR} .App-toolbar__extra-tools-trigger--mobile`)) {
		extraOpen.set(ed, false);
		ed.repaint();
	}
	if (!menuOpen.get(ed)) return;
	const inMenu = target.closest(`${TOP_BAR} [data-radix-popper-content-wrapper]`);
	if (!inMenu && !target.closest(`${TOP_BAR} [data-testid="main-menu-trigger"]`)) setMainMenu(ed, false);
}

export function phoneMenuChosen(ed: Editor, target: Element): void {
	if (extraOpen.get(ed) && target.closest(`${BAR} .App-toolbar__extra-tools-dropdown [role="menuitem"]`)) {
		extraOpen.set(ed, false);
		ed.repaint();
	}
	if (menuOpen.get(ed) && target.closest(`${TOP_BAR} [data-radix-popper-content-wrapper] [role="menuitem"]:not(.dropdown-menu__submenu-trigger)`)) setMainMenu(ed, false);
}

/** Escape closes the phone menu first. */
export function phoneMenuKey(ed: Editor, event: KeyboardEvent): boolean {
	if (event.key !== 'Escape' || !menuOpen.get(ed)) return false;
	setMainMenu(ed, false);
	return true;
}

/** app.onPointerDownEmitter: a press on the canvas closes every tool popover and the phone's More tools. */
export function phoneCanvasDown(ed: Editor): void {
	open.set(ed, null);
	extraOpen.set(ed, false);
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
		// The selection group's state is its popover; the others' also hold the compact style panel their tools show.
		showDeclared(ed, group.state, shown && (testid === 'toolbar-selection' ? isOpen : isOpen || group.options.includes(current)));
	}
	showDeclared(ed, EXTRA_TOOLS, shown && extraOpen.get(ed) === true);
	if (!shown) menuOpen.set(ed, false);
	showDeclared(ed, MAIN_MENU, shown && menuOpen.get(ed) === true);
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
		// A group whose declared state holds the compact panel keeps the page's own choice off it, so the panel is not written twice.
		button.dispatchEvent(new CustomEvent('mmset', { detail: on && (!GROUPS[testid] || testid === 'toolbar-selection') }));
		button.setAttribute('aria-pressed', String(on));
		button.classList.toggle('ToolIcon--checked', on);
		if (!GROUPS[testid]) continue;
		const title = ed.e.t(`toolBar.${type}`);
		const label = title.charAt(0).toUpperCase() + title.slice(1);
		button.setAttribute('title', label);
		button.setAttribute('aria-label', label);
	}
	for (const [testid, group] of Object.entries(GROUPS)) {
		// The selection popover is written twice (the toolbar's choice and the declared state): one shows.
		let shownOne = false;
		for (const popover of root.querySelectorAll<HTMLElement>(POPOVER)) {
			if (!group.options.every((option) => popover.querySelector(`button[data-testid="toolbar-${option}"]`))) continue;
			const wrapper = popover.closest<HTMLElement>('[data-radix-popper-content-wrapper]') ?? popover;
			wrapper.hidden = shownOne || open.get(ed) !== testid;
			shownOne ||= !wrapper.hidden;
		}
	}
}
