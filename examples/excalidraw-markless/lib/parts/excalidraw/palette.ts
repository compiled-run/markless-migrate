// CommandPalette's commands without its React dialog: the commands it builds from the editor's actions and the app's own items, the
// fuzzy filter over their haystacks, the categories in order and the selected row, given to the page's declared list by mmlist.
// CommandPalette.tsx and its categories module render JSX and import styles, so the command table is copied out of them.
import { toggleMinimap } from './minimap.ts';
import { alignActionsPredicate, groupPredicate, ungroupPredicate } from './arrange.ts';
import { copySelection, cut } from './clipboard.ts';
import { closeDialog, openDialog, openSearch } from './dialogs.ts';
import { travel } from './history.ts';
import { openCanvasBackground, openPanelPopover } from './properties.ts';
import { openLink } from './hyperlink.ts';
import { runAction, zoomToFit, type Action } from './menus.ts';
import type { Editor, El, Engine } from './state.ts';
import { toggleTheme } from './theme.ts';
import { setActiveTool, toggleLock, TOOLS } from './toolbar.ts';
import { zoom } from './viewport.ts';

const LIST = 'command-palette-results';
const DIALOG = '.command-palette-dialog';
const DEFAULT_CATEGORIES = { app: 'App', export: 'Export', tools: 'Tools', editor: 'Editor', elements: 'Elements', links: 'Links', library: 'Library' } as const;
const ORDER: Readonly<Record<string, number>> = { App: 1, Export: 2, Editor: 3, Tools: 4, Elements: 5, Links: 6 };

interface Command {
	readonly label: string;
	readonly category: string;
	readonly keywords?: readonly string[];
	readonly predicate?: boolean | ((ed: Editor) => boolean);
	readonly viewMode?: boolean;
	readonly perform?: (ed: Editor) => void;
	/** The captured row whose icon and shortcut this command shows, when it is named otherwise there (the theme's two labels). */
	readonly shownAs?: string;
	readonly order: number;
	readonly haystack: string;
}
type Spec = Omit<Command, 'order' | 'haystack' | 'label'> & { readonly label: (ed: Editor) => string };

const selected = (ed: Editor): El[] => ed.scene.getSelectedElements(ed.state);
const hasSelection = (ed: Editor) => selected(ed).length > 0;
const engine = (name: keyof Engine) => (ed: Editor) => runAction(ed, ed.e[name] as Action);
const property = (name: string) => (ed: Editor) => runAction(ed, ed.properties[name]!);
const arrange = (name: string) => (ed: Editor) => runAction(ed, ed.arrange[name]!);
const key = (k: string) => (ed: Editor) => ed.e.t(k);
const link = (url: string) => () => void window.open(url, '_blank', 'noopener noreferrer');

/** The action commands CommandPaletteInner lists, in its order: elements, editor, the clear-canvas and export-image items, export. */
function actionCommands(): Spec[] {
	const elements = DEFAULT_CATEGORIES.elements;
	const editor = DEFAULT_CATEGORIES.editor;
	const el = (label: Spec['label'], perform?: Spec['perform'], extra: Partial<Spec> = {}): Spec => ({ label, category: elements, perform, predicate: hasSelection, ...extra });
	const ed = (label: Spec['label'], perform?: Spec['perform'], extra: Partial<Spec> = {}): Spec => ({ label, category: editor, perform, ...extra });
	const zindex = (k: string, name: string, words: readonly string[]) => el(key(k), property(name), { keywords: words });
	return [
		el(key('labels.group'), arrange('group'), { predicate: (e) => groupPredicate(e.e, e.state, e.host) }),
		el(key('labels.ungroup'), arrange('ungroup'), { predicate: (e) => ungroupPredicate(e.e, e.state) }),
		el(key('labels.cut'), (e) => cut(e, null)),
		el(key('labels.copy'), copySelection),
		el(key('labels.delete'), (e) => e.deleteSelection()),
		el((e) => e.e.t('labels.wrapSelectionInFrame'), engine('actionWrapSelectionInFrame'), { predicate: (e) => hasSelection(e) && !selected(e).some((x) => e.e.isFrameLikeElement(x)) }),
		el(key('labels.toggleWrap'), engine('actionToggleWrap')),
		el(key('labels.copyStyles'), engine('actionCopyStyles')),
		el(key('labels.pasteStyles'), engine('actionPasteStyles')),
		zindex('labels.bringToFront', 'bringToFront', ['move up', 'zindex', 'layer']),
		zindex('labels.bringForward', 'bringForward', ['move up', 'zindex', 'layer']),
		zindex('labels.sendBackward', 'sendBackward', ['move down', 'zindex', 'layer']),
		zindex('labels.sendToBack', 'sendToBack', ['move down', 'zindex', 'layer']),
		...(['alignTop', 'alignBottom', 'alignLeft', 'alignRight', 'centerVertically', 'centerHorizontally'] as const).map((label, i) =>
			el(key(`labels.${label}`), arrange(['alignTop', 'alignBottom', 'alignLeft', 'alignRight', 'alignVerticallyCentered', 'alignHorizontallyCentered'][i]!), { predicate: (e) => alignActionsPredicate(e.e, e.state, e.host) }),
		),
		el(key('labels.duplicateSelection'), property('duplicateSelection')),
		el(key('labels.flipHorizontal'), engine('actionFlipHorizontal')),
		el(key('labels.flipVertical'), engine('actionFlipVertical')),
		el(key('helpDialog.zoomToSelection'), (e) => zoomToFit(e, true, 'contain'), { predicate: true, viewMode: true }),
		el(key('labels.zoomToFitViewport'), (e) => zoomToFit(e, true), { predicate: true, viewMode: true }),
		el(key('labels.increaseFontSize'), property('increaseFontSize')),
		el(key('labels.decreaseFontSize'), property('decreaseFontSize')),
		el((e) => e.e.t(selected(e)[0]?.type === 'arrow' ? 'labels.lineEditor.editArrow' : 'labels.lineEditor.edit'), undefined, { keywords: ['line'], predicate: (e) => selected(e).length === 1 && e.e.isLinearElement(selected(e)[0]) && !e.e.isElbowArrow(selected(e)[0]) }),
		el(key('helpDialog.cropStart'), undefined, { keywords: ['image', 'crop'], viewMode: true, predicate: false }),
		el((e) => e.e.t(selected(e).every((x) => e.e.isLineElement(x) && x.polygon) ? 'labels.polygon.breakPolygon' : 'labels.polygon.convertToPolygon'), undefined, { keywords: ['loop'], predicate: (e) => hasSelection(e) && selected(e).every((x) => e.e.isLineElement(x) && e.e.canBecomePolygon(x.points)) }),
		el((e) => e.e.t(selected(e)[0]?.link ? 'labels.link.edit' : 'labels.link.create'), (e) => void openLink(e), { predicate: (e) => selected(e).length === 1 }),
		el(key('labels.copyElementLink'), undefined, { predicate: (e) => selected(e).length === 1 || (selected(e).length > 1 && Object.keys(e.state.selectedGroupIds).length > 0) }),
		el(key('labels.linkToElement'), undefined, { predicate: (e) => selected(e).length === 1 }),
		ed(key('buttons.undo'), (e) => travel(e, 'undo')),
		ed(key('buttons.redo'), (e) => travel(e, 'redo')),
		ed(key('buttons.zoomIn'), (e) => zoom(e, 'in'), { viewMode: true }),
		ed(key('buttons.zoomOut'), (e) => zoom(e, 'out'), { viewMode: true }),
		ed(key('buttons.resetZoom'), (e) => zoom(e, 'reset'), { viewMode: true }),
		ed(key('helpDialog.zoomToFit'), (e) => zoomToFit(e, false), { viewMode: true }),
		ed(key('buttons.zenMode'), engine('actionToggleZenMode'), { viewMode: true, predicate: (e) => e.host.editorInterface.formFactor !== 'phone' }),
		ed(key('labels.viewMode'), engine('actionToggleViewMode'), { viewMode: true }),
		ed(key('labels.toggleGrid'), engine('actionToggleGridMode'), { viewMode: true, keywords: ['snap'] }),
		ed(key('labels.minimap'), toggleMinimap, { viewMode: true, keywords: ['map', 'overview', 'navigator', 'navigation'] }),
		ed(key('buttons.objectsSnapMode'), engine('actionToggleObjectsSnapMode'), { viewMode: false }),
		ed(key('labels.showHints'), engine('actionToggleShowHints'), { viewMode: false, keywords: ['hint', 'hints', 'tip', 'tips'] }),
		ed(key('welcomeScreen.defaults.helpHint'), (e) => openDialog(e, 'help'), { viewMode: true }),
		ed(key('labels.selectAll'), engine('actionSelectAll'), { viewMode: false }),
		ed((e) => e.e.t(e.scene.getSelectedElements({ selectedElementIds: e.state.selectedElementIds, includeBoundTextElement: false }).every((x: El) => !x.locked) ? 'labels.elementLock.lock' : 'labels.elementLock.unlock'), engine('actionToggleElementLock'), {
			predicate: (e) => hasSelection(e) && !selected(e).some((x) => x.locked && x.frameId),
		}),
		ed(key('labels.elementLock.unlockAll'), engine('actionUnlockAllElements'), { viewMode: false, predicate: (e) => !hasSelection(e) && e.scene.getNonDeletedElements().some((x: El) => x.locked) }),
		ed(key('stats.fullTitle'), engine('actionToggleStats'), { viewMode: true, keywords: ['edit', 'attributes', 'customize'] }),
		ed(key('labels.clearCanvas'), (e) => openDialog(e, 'clearCanvas'), { keywords: ['delete', 'destroy'], viewMode: false }),
		{ label: key('buttons.exportImage'), category: DEFAULT_CATEGORIES.export, keywords: ['export', 'image', 'png', 'jpeg', 'svg', 'clipboard', 'picture'], perform: (e) => openDialog(e, 'imageExport') },
		{ label: key('buttons.save'), category: DEFAULT_CATEGORIES.export, predicate: (e) => !!e.state.fileHandle && !e.state.viewModeEnabled },
		{ label: key('exportDialog.disk_title'), category: DEFAULT_CATEGORIES.export, viewMode: true },
		{ label: key('labels.copyAsPng'), category: DEFAULT_CATEGORIES.export, keywords: ['png', 'clipboard', 'copy'], predicate: (e) => e.scene.getNonDeletedElements().length > 0 },
		{ label: key('labels.copyAsSvg'), category: DEFAULT_CATEGORIES.export, keywords: ['svg', 'clipboard', 'copy'], predicate: (e) => e.scene.getNonDeletedElements().length > 0 },
	];
}

/** Tools.tsx's TOOLS, in its order (the palette lists every tool, ported or not). */
const TOOL_ORDER = ['hand', 'selection', 'rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'stickynote', 'image', 'eraser', 'frame', 'autoshape', 'embeddable', 'laser', 'bucketfill', 'lasso'] as const;

/** CommandPaletteInner's additionalCommands, then excalidraw-app's customCommandPaletteItems. */
function otherCommands(): Spec[] {
	const { app, tools, elements, editor, links } = DEFAULT_CATEGORIES;
	return [
		{ label: (e) => e.e.t(e.state.theme === e.e.THEME.DARK ? 'buttons.lightMode' : 'buttons.darkMode'), category: app, keywords: ['toggle', 'dark', 'light', 'mode', 'theme'], viewMode: true, perform: (e) => toggleTheme(e), shownAs: 'Dark mode' },
		{ label: key('toolBar.library'), category: app, viewMode: false },
		{ label: key('search.title'), category: app, viewMode: true, perform: openSearch },
		{ label: key('labels.shapeSwitch'), category: elements },
		{ label: key('labels.changeStroke'), keywords: ['color', 'outline'], category: elements, viewMode: false, predicate: (e) => hasSelection(e) && selected(e).some((x) => e.e.hasStrokeColor(x.type)), perform: () => openPanelPopover('elementStroke') },
		{ label: key('labels.changeBackground'), keywords: ['color', 'fill'], category: elements, viewMode: false, predicate: (e) => hasSelection(e) && selected(e).some((x) => e.e.hasFillStyle(x.type)), perform: () => openPanelPopover('elementBackground') },
		{ label: key('labels.canvasBackground'), keywords: ['color'], category: editor, viewMode: false, perform: openCanvasBackground },
		...TOOL_ORDER.map((type): Spec => ({ label: key(`toolBar.${type}`), category: tools, keywords: ['toolbar'], viewMode: false, perform: TOOLS[type] ? (e) => setActiveTool(e, type) : undefined })),
		{ label: key('toolBar.lock'), category: tools, viewMode: false, perform: toggleLock },
		{ label: (e) => `${e.e.t('labels.textToDiagram')}...`, category: tools, viewMode: false },
		{ label: (e) => `${e.e.t('toolBar.mermaidToExcalidraw')}...`, category: tools, viewMode: false },
		{ label: key('labels.liveCollaboration'), category: app, keywords: ['team', 'multiplayer', 'share', 'public', 'session', 'invite'] },
		{ label: key('roomDialog.button_stopSession'), category: app, predicate: false, keywords: ['stop', 'session', 'end', 'leave', 'close', 'exit', 'collaboration'] },
		{ label: key('labels.share'), category: app, keywords: ['link', 'shareable', 'readonly', 'export', 'publish', 'snapshot', 'url', 'collaborate', 'invite'] },
		{ label: () => 'GitHub', category: links, predicate: true, keywords: ['issues', 'bugs', 'requests', 'report', 'features', 'social', 'community'], perform: link('https://github.com/excalidraw/excalidraw') },
		{ label: key('labels.followUs'), category: links, predicate: true, keywords: ['twitter', 'contact', 'social', 'community'], perform: link('https://x.com/excalidraw') },
		{ label: key('labels.discordChat'), category: links, predicate: true, keywords: ['chat', 'talk', 'contact', 'bugs', 'requests', 'report', 'feedback', 'suggestions', 'social', 'community'], perform: link('https://discord.gg/UexuTaE') },
		{ label: () => 'YouTube', category: links, predicate: true, keywords: ['features', 'tutorials', 'howto', 'help', 'community'], perform: link('https://youtube.com/@excalidraw') },
		{ label: () => 'Excalidraw+', category: links, predicate: true, keywords: ['plus', 'cloud', 'server'], perform: () => void window.open('https://plus.excalidraw.com/plus?utm_source=excalidraw&utm_medium=app&utm_content=command_palette', '_blank') },
		{ label: () => 'Sign up', category: links, predicate: true, keywords: ['excalidraw', 'plus', 'cloud', 'server', 'signin', 'login', 'signup'], perform: () => void window.open('https://app.excalidraw.com?utm_source=excalidraw&utm_medium=app&utm_content=command_palette', '_blank') },
		{ label: key('overwriteConfirm.action.excalidrawPlus.button'), category: DEFAULT_CATEGORIES.export, predicate: true, keywords: ['plus', 'export', 'save', 'backup'] },
		{ label: key('labels.installPWA'), category: app, predicate: false },
	];
}

interface Palette {
	commands: Command[];
	search: string;
	current: Command | null;
	matching: Record<string, Command[]>;
}
const palettes = new WeakMap<Editor, Palette>();
// CommandPalette's lastUsedPaletteItem atom: the command run last, across openings.
const lastUsed = new WeakMap<Editor, Command>();

/** The allCommands effect: each command's label, order and haystack as the palette opens (they do not follow the state while it is open). */
function buildCommands(ed: Editor): Command[] {
	return [...actionCommands(), ...otherCommands()].map((spec) => {
		const label = spec.label(ed);
		return { ...spec, label, order: ORDER[spec.category] ?? 10, haystack: `${ed.e.deburr(label.toLocaleLowerCase())} ${spec.keywords?.join(' ') || ''}` };
	});
}

/** isCommandAvailable. */
function available(ed: Editor, command: Command): boolean {
	if (command.viewMode === false && ed.state.viewModeEnabled) return false;
	return typeof command.predicate === 'function' ? command.predicate(ed) : command.predicate === undefined || command.predicate;
}

const byCategory = (commands: readonly Command[]): Record<string, Command[]> => {
	const groups: Record<string, Command[]> = {};
	for (const command of commands) (groups[command.category] ??= []).push(command);
	return groups;
};

/** The matching-commands effect: every available command by category, or the fuzzy matches of the search best first; the first selected. */
function match(ed: Editor, palette: Palette): void {
	const recent = lastUsed.get(ed);
	let matching = palette.commands.filter((c) => available(ed, c)).sort((a, b) => a.order - b.order);
	if (!palette.search) {
		const showLastUsed = recent && available(ed, recent);
		palette.matching = byCategory(showLastUsed ? matching.filter((c) => c.label !== recent.label) : matching);
		palette.current = showLastUsed ? recent : (matching[0] ?? null);
		return;
	}
	const query = ed.e.deburr(palette.search.toLocaleLowerCase().replace(/[<>_| -]/g, ''));
	matching = ed.e.fuzzy.filter(query, matching, { extract: (c: Command) => c.haystack }).sort((a: { score: number }, b: { score: number }) => b.score - a.score).map((r: { original: Command }) => r.original);
	palette.matching = byCategory(matching);
	palette.current = matching[0] ?? null;
}

/** The rows the dialog renders: the recent command first while nothing is searched, then each category's commands. */
function showRows(ed: Editor, palette: Palette): void {
	const recent = lastUsed.get(ed);
	const row = (command: Command, group: string, disabled = false) => ({
		key: command.label,
		group,
		class: ['command-item', command.label === palette.current?.label && 'item-selected', disabled && 'item-disabled'].filter(Boolean).join(' '),
		title: disabled ? ed.e.t('commandPalette.itemNotAvailable') : '',
		label: command.label,
		icon: command.shownAs ?? command.label,
		shortcut: command.shownAs ?? command.label,
	});
	const items = [
		...(recent && !palette.search ? [row(recent, ed.e.t('commandPalette.recents'), !available(ed, recent))] : []),
		...Object.entries(palette.matching).flatMap(([category, commands]) => commands.map((command) => row(command, category))),
	];
	ed.container.dispatchEvent(new CustomEvent('mmlist', { bubbles: true, detail: { name: LIST, items } }));
}

/** The palette's rows for a fresh opening, given to the page before the dialog shows, so its first render holds them. */
export function startPalette(ed: Editor): void {
	const palette: Palette = { commands: buildCommands(ed), search: '', current: null, matching: {} };
	const recent = lastUsed.get(ed);
	// setLastUsed: the recent command is the same-labelled one of this opening.
	if (recent) {
		const same = palette.commands.find((c) => c.label === recent.label);
		if (same) lastUsed.set(ed, same);
		else lastUsed.delete(ed);
	}
	palettes.set(ed, palette);
	match(ed, palette);
	showRows(ed, palette);
}

const isOpen = (ed: Editor) => ed.state.openDialog?.name === 'commandPalette';

/** The palette's TextField: each change searches again. */
export function paletteInput(ed: Editor, target: Element): boolean {
	const palette = palettes.get(ed);
	if (!palette || !isOpen(ed) || !(target instanceof HTMLInputElement) || !target.closest(DIALOG)) return false;
	palette.search = target.value;
	match(ed, palette);
	showRows(ed, palette);
	return true;
}

// The characters typed while the palette is open but its input is not on the page yet, by editor.
const early = new WeakMap<Editor, string>();

/** CommandPalette opens inside the key's event and its input has the focus there, so what is typed straight after goes into the
 * search. The page inserts the declared dialog when its markup is ready, which can be a task or more later: a character typed
 * before then is the search's, written into the input as it is inserted (not a tool key on the canvas). */
export function paletteEarlyKey(ed: Editor, event: KeyboardEvent): boolean {
	if (!palettes.has(ed) || !isOpen(ed) || document.querySelector(`${DIALOG} input`)) return false;
	if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return false;
	event.preventDefault();
	const waiting = early.has(ed);
	early.set(ed, (early.get(ed) ?? '') + event.key);
	if (waiting) return true;
	const write = (): boolean => {
		const input = document.querySelector<HTMLInputElement>(`${DIALOG} input`);
		if (!input) return false;
		const typed = early.get(ed) ?? '';
		early.delete(ed);
		if (!isOpen(ed)) return true;
		input.value += typed;
		input.setSelectionRange(input.value.length, input.value.length);
		paletteInput(ed, input);
		return true;
	};
	const observer = new MutationObserver(() => void (write() && observer.disconnect()));
	observer.observe(ed.container.ownerDocument.body, { childList: true, subtree: true });
	return true;
}

/** executeCommand: the palette closes, then the command runs and becomes the recent one. */
function execute(ed: Editor, command: Command): void {
	if (!isOpen(ed)) return;
	document.body.classList.add('excalidraw-animations-disabled');
	closeDialog(ed, false);
	command.perform?.(ed);
	lastUsed.set(ed, command);
	requestAnimationFrame(() => document.body.classList.remove('excalidraw-animations-disabled'));
}

/** A row picked (mmpick): the command with that label, unless it is the recent one shown disabled. */
export function palettePick(ed: Editor, key: string): void {
	const palette = palettes.get(ed);
	const recent = lastUsed.get(ed);
	const command = recent?.label === key && !palette?.search ? recent : Object.values(palette?.matching ?? {}).flat().find((c) => c.label === key);
	if (command && available(ed, command)) execute(ed, command);
}

/** onMouseMove on a row: it becomes the selected one. */
export function paletteHover(ed: Editor, target: Element): boolean {
	const row = target.closest(`[data-mm-of="${LIST}"]`);
	const palette = palettes.get(ed);
	if (!row || !palette || !isOpen(ed)) return false;
	const label = row.getAttribute('data-mm-item');
	const recent = lastUsed.get(ed);
	const command = recent?.label === label && !palette.search ? recent : Object.values(palette.matching).flat().find((c) => c.label === label);
	if (!command || (command === recent && !available(ed, recent)) || command === palette.current) return true;
	palette.current = command;
	showRows(ed, palette);
	return true;
}

/** handleKeyDown: the arrows move the selection through the rows (the recent command first and last), Enter runs it. */
export function paletteKey(ed: Editor, event: KeyboardEvent): boolean {
	const palette = palettes.get(ed);
	if (!palette || !isOpen(ed) || !['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) return false;
	const matching = Object.values(palette.matching).flat();
	const recent = lastUsed.get(ed);
	const considerLastUsed = recent && !palette.search && available(ed, recent);
	const index = matching.findIndex((c) => c.label === palette.current?.label);
	event.preventDefault();
	if (event.key === 'Enter') {
		const current = palette.current;
		if (current) setTimeout(() => execute(ed, current));
		return true;
	}
	if (event.key === 'ArrowUp') {
		if (considerLastUsed && index === 0) palette.current = recent;
		else if (considerLastUsed && palette.current === recent) palette.current = matching[matching.length - 1] ?? palette.current;
		else palette.current = matching[index === -1 || index === 0 ? matching.length - 1 : (index - 1) % matching.length] ?? palette.current;
	} else if (considerLastUsed && (!palette.current || index === matching.length - 1)) palette.current = recent;
	else if (considerLastUsed && palette.current === recent) palette.current = matching[0] ?? palette.current;
	else palette.current = matching[(index + 1) % matching.length] ?? palette.current;
	showRows(ed, palette);
	return true;
}
