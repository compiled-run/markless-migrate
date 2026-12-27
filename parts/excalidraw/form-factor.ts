// App.tsx's editorInterface: the form factor measured from the container, and the root classes the phone layout's styles key off.
import { runAction } from './menus.ts';
import { propertyActions } from './properties.ts';
import { rootClass, type Editor } from './state.ts';

/** App.tsx's refreshEditorInterface, run when the editor starts and when the container is resized. */
export function refreshEditorInterface(ed: Editor): void {
	const { e } = ed;
	const { width, height } = ed.container.getBoundingClientRect();
	const previous = ed.host.editorInterface;
	ed.host.editorInterface = {
		...previous,
		desktopUIMode: e.loadDesktopUIModePreference() ?? previous.desktopUIMode,
		formFactor: e.getFormFactor(width, height),
		userAgent: e.createUserAgentDescriptor(navigator.userAgent),
		canFitSidebar: width > e.MQ_RIGHT_SIDEBAR_MIN_WIDTH,
		isLandscape: width > height,
	};
	showFormFactor(ed);
}

/** App.tsx's root classes `excalidraw--mobile` and `excalidraw--mobile-toolbar` (the default UI is always on here). */
export function showFormFactor(ed: Editor): void {
	const phone = ed.host.editorInterface.formFactor === 'phone';
	rootClass(ed, 'excalidraw--mobile', phone);
	rootClass(ed, 'excalidraw--mobile-toolbar', phone && !ed.state.viewModeEnabled);
	showShareLabel(ed);
	showPhoneOverflow(ed);
}

// editorInterface's MQ_MIN_WIDTH_DESKTOP: from this editor width a desktop's collaboration trigger shows its label.
const MQ_MIN_WIDTH_DESKTOP = 1440;
const shareIcons = new WeakMap<HTMLElement, { readonly icon: readonly Node[]; readonly label: Text }>();

/**
 * LiveCollaborationTrigger: the share icon on a phone or tablet, or in an editor narrower than MQ_MIN_WIDTH_DESKTOP; else
 * labels.share as its text, the button as wide as the label (width: auto).
 */
function showShareLabel(ed: Editor): void {
	const iconOnly = ed.host.editorInterface.formFactor !== 'desktop' || ed.state.width < MQ_MIN_WIDTH_DESKTOP;
	for (const button of ed.container.querySelectorAll<HTMLElement>('button.excalidraw-button.collab-button')) {
		let kept = shareIcons.get(button);
		if (!kept) {
			const icon = [...button.childNodes].filter((node) => !(node instanceof Element && node.classList.contains('CollabButton-collaborators')));
			kept = { icon, label: document.createTextNode('') };
			shareIcons.set(button, kept);
		}
		const first = kept.icon[0];
		if (iconOnly && kept.label.parentNode === button) {
			kept.label.replaceWith(...kept.icon);
			button.style.removeProperty('width');
		} else if (!iconOnly && first?.parentNode === button) {
			kept.label.data = ed.e.t('labels.share');
			button.insertBefore(kept.label, first);
			for (const node of kept.icon) node.parentNode === button && button.removeChild(node);
			button.style.width = 'auto';
		} else if (!iconOnly) kept.label.data = ed.e.t('labels.share');
	}
}

/** handleCanvasPointerDown: a pen or touch press marks the screen as a touch screen for the rest of the session. */
export function notePointerType(ed: Editor, event: PointerEvent): void {
	if (!ed.host.editorInterface.isTouchScreen && (event.pointerType === 'pen' || event.pointerType === 'touch')) ed.host.editorInterface = { ...ed.host.editorInterface, isTouchScreen: true };
}

// MobileToolbar's sizes: seven tools fit at least (hand, selection, freedraw, eraser, rectangle, arrow, others); the text, image and
// frame tools come out of More tools one by one as the toolbar is wider.
const TOOL = { width: 36, gap: 4, min: 7 } as const;
const OUTSIDE_TOOLS = ['image', 'frame'] as const;
// CompactShapeActions' sizes (phone): seven actions and undo and redo fit at least; delete, then duplicate, come out of the extra
// actions as the island is wider.
const ACTION = { width: 32, gap: 6, min: 9 } as const;
const fits = (sizes: { readonly width: number; readonly gap: number; readonly min: number }, available: number, extra: number) => available >= sizes.min * sizes.width + (sizes.min - 1) * sizes.gap + extra * (sizes.width + sizes.gap);
// The duplicate icon (DuplicateIcon), which the page holds nowhere else at rest; the delete icon is the trash icon the menu's reset item draws.
const DUPLICATE_ICON = '<svg aria-hidden="true" focusable="false" role="img" viewBox="0 0 20 20" class="" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><g stroke-width="1.25"><path d="M14.375 6.458H8.958a2.5 2.5 0 0 0-2.5 2.5v5.417a2.5 2.5 0 0 0 2.5 2.5h5.417a2.5 2.5 0 0 0 2.5-2.5V8.958a2.5 2.5 0 0 0-2.5-2.5Z"></path><path clip-rule="evenodd" d="M11.667 3.125c.517 0 .986.21 1.325.55.34.338.55.807.55 1.325v1.458H8.333c-.485 0-.927.185-1.26.487-.343.312-.57.75-.609 1.24l-.005 5.357H5a1.87 1.87 0 0 1-1.326-.55 1.87 1.87 0 0 1-.549-1.325V5c0-.518.21-.987.55-1.326.338-.34.807-.549 1.325-.549h6.667Z"></path></g></svg>';
const made = new WeakMap<Element, Map<string, HTMLElement>>();
// By editor: the actions island shown, with the app state and editor size it was first shown with; until either changes, the island
// has not rendered again. An island hidden (the editor no longer a phone) is unmounted on the original: shown again, it mounts again.
const islandMount = new WeakMap<Element, { readonly island: Element; readonly state: Editor['state']; readonly width: number; readonly height: number }>();
const RESIZE_KEYS = new Set(['width', 'height', 'offsetTop', 'offsetLeft']);

function iconNode(markup: string): Node {
	const holder = document.createElement('template');
	holder.innerHTML = markup;
	return holder.content.firstChild!;
}

/** ImageToolButton and FrameToolButton as MobileToolbar renders them outside More tools (hideShortcut: the title without its key). */
function toolButton(ed: Editor, tool: (typeof OUTSIDE_TOOLS)[number], from: Element): HTMLElement {
	const button = document.createElement('button');
	button.className = 'ToolIcon ToolIcon_type_toggle ToolIcon_size_medium';
	button.type = 'button';
	const label = ed.e.t(tool === 'image' ? 'toolBar.image' : 'toolBar.frame');
	button.title = label;
	button.setAttribute('aria-label', label);
	button.setAttribute('aria-pressed', 'false');
	button.setAttribute('data-testid', `toolbar-${tool}`);
	button.setAttribute('aria-disabled', 'false');
	const icon = document.createElement('div');
	icon.className = 'ToolIcon__icon';
	const svg = from.querySelector('svg');
	if (svg) icon.append(svg.cloneNode(true));
	button.append(icon);
	return button;
}

/** renderAction("duplicateSelection" | "deleteSelectedElements") in a compact-action-item: disabled with nothing selected. */
function actionItem(ed: Editor, name: 'duplicate' | 'delete', trash: Element | null): HTMLElement {
	const item = document.createElement('div');
	item.className = 'compact-action-item';
	const button = document.createElement('button');
	button.className = 'ToolIcon_type_button ToolIcon_size_medium ToolIcon_type_button--show ToolIcon';
	const label = ed.e.t(name === 'duplicate' ? 'labels.duplicateSelection' : 'labels.delete');
	button.title = name === 'duplicate' ? `${label} — ${ed.e.getShortcutKey('CtrlOrCmd+D')}` : label;
	button.setAttribute('aria-label', label);
	button.type = 'button';
	button.style.background = 'var(--mobile-action-button-bg)';
	const icon = document.createElement('div');
	icon.className = 'ToolIcon__icon';
	icon.setAttribute('aria-hidden', 'true');
	const svg = name === 'duplicate' ? iconNode(DUPLICATE_ICON) : trash?.cloneNode(true);
	if (svg) icon.append(svg);
	button.append(icon);
	item.append(button);
	// The action's perform, as renderAction's button runs it.
	button.addEventListener('click', () => {
		if (name === 'duplicate') runAction(ed, propertyActions(ed.e).duplicateSelection!);
		else ed.deleteSelection();
	});
	return item;
}

/**
 * MobileToolbar and CompactShapeActions on a phone: the image and frame tools shown beside the others once the toolbar is wide
 * enough (and left out of More tools), and delete then duplicate beside undo and redo once the actions island is.
 */
function showPhoneOverflow(ed: Editor): void {
	const own = made.get(ed.container) ?? made.set(ed.container, new Map()).get(ed.container)!;
	const toolbar = [...ed.container.querySelectorAll<HTMLElement>('.mobile-toolbar')].find((el) => el.checkVisibility());
	if (toolbar) {
		const width = toolbar.getBoundingClientRect().width;
		const more = [...toolbar.children].find((child) => child.classList.contains('dropdown-menu-event-wrapper'));
		OUTSIDE_TOOLS.forEach((tool, i) => {
			const outside = fits(TOOL, width, i + 2);
			const items = [...document.querySelectorAll(`.dropdown-menu-item[data-testid="toolbar-${tool}"]`)];
			let button = own.get(tool);
			if (outside && !button && items[0]) own.set(tool, (button = toolButton(ed, tool, items[0])));
			if (button && outside && button.parentElement !== toolbar) toolbar.insertBefore(button, more ?? null);
			if (button && !outside) button.remove();
			// More tools lists the tool only while it is not outside.
			for (const item of items) if (item.closest('.App-bottom-bar, [data-mm-layer]')) (item as HTMLElement).hidden = outside;
		});
	}
	const island = [...ed.container.querySelectorAll<HTMLElement>('.mobile-shape-actions')].find((el) => el.checkVisibility());
	const row = island && [...island.children].find((child) => child.querySelector(':scope > .compact-action-item [data-testid="button-undo"], :scope > .compact-action-item [aria-label]'));
	if (!island || !row) {
		islandMount.delete(ed.container);
		return;
	}
	// CompactShapeActions reads the island's width from its ref while it renders: the render that mounts the island reads none, and
	// the width counts only from the next render, which a state change brings (a resize alone does not render it again).
	// The editor's size and offsets come with the resize that mounts it on the original, in that same render (here the state takes
	// them a moment later, so they are read from the container); a later resize renders it again.
	const box = ed.container.getBoundingClientRect();
	const known = islandMount.get(ed.container);
	const mount = known?.island === island ? known : islandMount.set(ed.container, { island, state: ed.state, width: box.width, height: box.height }).get(ed.container)!;
	const changed = Object.keys(ed.state).some((key) => !RESIZE_KEYS.has(key) && (ed.state as Record<string, unknown>)[key] !== (mount.state as Record<string, unknown>)[key]);
	const rendered = changed || box.width !== mount.width || box.height !== mount.height;
	const width = rendered ? island.getBoundingClientRect().width : 0;
	const trash = document.querySelector('[data-testid="clear-canvas-button"] svg');
	const selected = ed.scene.getSelectedElements(ed.state).length > 0;
	(['delete', 'duplicate'] as const).forEach((name, i) => {
		const outside = fits(ACTION, width, i + 1);
		let item = own.get(name);
		if (outside && !item) own.set(name, (item = actionItem(ed, name, trash)));
		if (item && !outside) item.remove();
		if (!item || !outside) return;
		const button = item.firstElementChild as HTMLButtonElement;
		button.disabled = !selected;
		button.querySelector('.ToolIcon__icon')?.setAttribute('aria-disabled', String(!selected));
		if (item.parentElement !== row) row.append(item);
	});
	// renderAction order: undo, redo, duplicate, delete.
	const dup = own.get('duplicate');
	const del = own.get('delete');
	if (dup?.parentElement === row && del?.parentElement === row && dup.nextElementSibling !== del) row.insertBefore(dup, del);
}

